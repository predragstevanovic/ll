package com.labellens.runtime;

import com.labellens.api.ScanResponse;
import com.labellens.api.ScanResponse.State;
import com.labellens.api.ScanResponse.Step;
import com.labellens.cache.CacheStore;
import com.labellens.cache.CanonicalHasher;
import com.labellens.cache.SingleFlightCache;
import com.labellens.config.LabelLensProperties;
import com.labellens.domain.AdditiveInfo;
import com.labellens.domain.DeterministicRuleEngine;
import com.labellens.domain.FieldConfidence;
import com.labellens.domain.LabelExtraction;
import com.labellens.domain.NutritionFacts;
import com.labellens.domain.RuleProfile;
import com.labellens.domain.Status;
import com.labellens.domain.TriggeredRule;
import com.labellens.domain.Verdict;
import com.labellens.llm.LlmGateway;
import com.labellens.llm.ModelPricing;
import com.labellens.rag.AdditiveRepository;
import com.labellens.routing.QueryRouter;
import com.labellens.telemetry.AuditRecorder;
import com.labellens.telemetry.TelemetryCounters;
import java.math.BigDecimal;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import tools.jackson.databind.json.JsonMapper;

/**
 * The Agent Runtime: every model call goes through here, wrapped in input
 * guardrails, layered caching, deterministic rules, and output invariants.
 */
@Service
public class AgentRuntimeHarness {

    public record Caller(UUID userId, boolean authenticated) {}

    record ExtractionEntry(LabelExtraction label, LlmGateway.Usage usage) {}

    record VerdictBundle(Verdict verdict, List<AdditiveInfo> additives, String explanation,
                         String route, String routeReason, String modelId,
                         long llmMs, long dbMs, long promptTokens, long completionTokens, BigDecimal costUsd) {}

    record PendingScan(String scanId, UUID userId, LabelExtraction label, RuleProfile rules, String question,
                       String imageHash, String cacheStatus, long cacheMs, long llmMs,
                       long promptTokens, long completionTokens, BigDecimal costUsd, String extractModel, String lang) {}

    /** UI languages the explanation can be written in; anything else falls back to English. */
    public static final java.util.Map<String, String> LANGUAGES = java.util.Map.of(
            "en", "English",
            "sr", "Serbian, ekavian, Latin script (for example: dete, mleko, so, belančevine; never ijekavian or Croatian words)",
            "de", "German", "es", "Spanish", "fr", "French", "it", "Italian");

    public static String lang(String raw) {
        String l = raw == null ? "en" : raw.strip().toLowerCase(Locale.ROOT);
        if (l.length() > 2) l = l.substring(0, 2);
        return LANGUAGES.containsKey(l) ? l : "en";
    }

    static final Duration EXTRACT_TTL = Duration.ofDays(7);
    static final Duration VERDICT_TTL = Duration.ofHours(24);
    static final Duration PENDING_TTL = Duration.ofMinutes(30);

    static final String EXPLAIN_SYSTEM = """
            You explain a food-label verdict to a shopper in plain language.
            The verdict status and triggered rules you receive were computed deterministically and are final:
            never change, soften, or contradict them, and never state a different status.
            Use only the label data and additive context provided; if something is not in the context, say it is unknown.
            Write 3 to 5 short sentences of plain text. No medical diagnoses, no markdown of any kind (no asterisks, headings or lists).
            If the shopper asked a question, answer it directly in the first sentence.
            Write in the language named in <reply_language>.
            """;

    private static final Pattern CONTRADICTION = Pattern.compile(
            "\\b(status|verdict)\\s*(is|:)\\s*(pass|warn|fail)\\b|\\bperfectly safe\\b|\\bcompletely safe\\b",
            Pattern.CASE_INSENSITIVE);

    private final InputGuardrail guardrail;
    private final CanonicalHasher hasher;
    private final SingleFlightCache cache;
    private final CacheStore store;
    private final LlmGateway llm;
    private final DeterministicRuleEngine rules;
    private final AdditiveRepository additives;
    private final QueryRouter router;
    private final TelemetryCounters counters;
    private final AuditRecorder audit;
    private final JsonMapper json;
    private final LabelLensProperties props;

    public AgentRuntimeHarness(InputGuardrail guardrail, CanonicalHasher hasher, SingleFlightCache cache,
                               CacheStore store, LlmGateway llm, DeterministicRuleEngine rules,
                               AdditiveRepository additives, QueryRouter router, TelemetryCounters counters,
                               AuditRecorder audit, JsonMapper json, LabelLensProperties props) {
        this.guardrail = guardrail;
        this.hasher = hasher;
        this.cache = cache;
        this.store = store;
        this.llm = llm;
        this.rules = rules;
        this.additives = additives;
        this.router = router;
        this.counters = counters;
        this.audit = audit;
        this.json = json;
        this.props = props;
    }

    public ScanResponse analyze(byte[] image, String rawQuestion, RuleProfile profile, Caller caller) {
        return analyze(image, rawQuestion, profile, caller, "en");
    }

    public ScanResponse analyze(byte[] image, String rawQuestion, RuleProfile profile, Caller caller, String rawLang) {
        String lang = lang(rawLang);
        long t0 = System.nanoTime();
        List<Step> steps = new ArrayList<>();
        counters.hit("scans");

        String mediaType = guardrail.validateImage(image);
        String question = guardrail.sanitizeQuestion(rawQuestion);
        steps.add(new Step("GUARDRAIL", "OK " + mediaType, ms(t0)));

        String imageHash = hasher.imageHash(image);
        long tc = System.nanoTime();
        long[] llmMs = {0};
        SingleFlightCache.Result<ExtractionEntry> ext = cache.getOrCompute(
                CanonicalHasher.extractKey(imageHash), EXTRACT_TTL,
                s -> json.readValue(s, ExtractionEntry.class), json::writeValueAsString,
                () -> {
                    LlmGateway.Extraction x = llm.extract(image, mediaType);
                    llmMs[0] = x.usage().latencyMs();
                    return new ExtractionEntry(x.label(), x.usage());
                });
        long cacheMs = Math.max(0, ms(tc) - llmMs[0]);
        steps.add(new Step("L2_EXTRACT", ext.hit() ? "HIT" : "MISS", cacheMs));
        if (!ext.hit()) steps.add(new Step("VISION_EXTRACTION", ext.value().usage().modelId(), llmMs[0]));

        LabelExtraction label = ext.value().label();
        if (!label.foodLabel()) {
            throw new GuardrailException(HttpStatus.UNPROCESSABLE_CONTENT, "NOT_A_LABEL",
                    "This image does not look like a product label. Try a closer, well-lit photo of the back panel.");
        }

        long pt = ext.hit() ? 0 : ext.value().usage().promptTokens();
        long ct = ext.hit() ? 0 : ext.value().usage().completionTokens();
        BigDecimal cost = ModelPricing.estimateUsd(ext.value().usage().modelId(), pt, ct);
        String scanId = UUID.randomUUID().toString();
        String cacheStatus = ext.hit() ? "HIT_EXTRACT" : "MISS";

        if (label.confidence().min() < props.harness().hitlConfidenceThreshold()) {
            counters.hit("hitl:pending");
            PendingScan pending = new PendingScan(scanId, caller.userId(), label, profile, question, imageHash,
                    cacheStatus, cacheMs, llmMs[0], pt, ct, cost, ext.value().usage().modelId(), lang);
            store.set(pendingKey(scanId), json.writeValueAsString(pending), PENDING_TTL);
            steps.add(new Step("HITL_GATE", "PENDING min confidence " + fmt(label.confidence().min()), 0));
            return pendingResponse(pending, steps, ms(t0));
        }

        return complete(scanId, caller, label, profile, question, imageHash, false, cacheStatus,
                cacheMs, llmMs[0], pt, ct, cost, ext.value().usage().modelId(), steps, t0, lang);
    }

    /** What the vision model read from a label photo, without a verdict: fills the "snap the label" form. */
    public record Extracted(boolean foodLabel, String productName, NutritionFacts nutrition, List<String> ingredients,
                            FieldConfidence confidence, String modelId, boolean cached, long ms) {}

    /**
     * Vision extraction only (same L2 cache and single-flight lock as {@link #analyze}), so the
     * user can check and edit the values before the rules run.
     */
    public Extracted extract(byte[] image) {
        long t0 = System.nanoTime();
        counters.hit("extract");
        String mediaType = guardrail.validateImage(image);
        SingleFlightCache.Result<ExtractionEntry> ext = cache.getOrCompute(
                CanonicalHasher.extractKey(hasher.imageHash(image)), EXTRACT_TTL,
                s -> json.readValue(s, ExtractionEntry.class), json::writeValueAsString,
                () -> {
                    LlmGateway.Extraction x = llm.extract(image, mediaType);
                    return new ExtractionEntry(x.label(), x.usage());
                });
        LabelExtraction l = ext.value().label();
        return new Extracted(l.foodLabel(), l.productName(), l.per100g(), l.ingredients(), l.confidence(),
                ext.value().usage().modelId(), ext.hit(), ms(t0));
    }

    private static final Pattern E_CODE = Pattern.compile("\\bE\\s?-?(\\d{3,4}[a-z]?)\\b",Pattern.CASE_INSENSITIVE);

    /**
     * A question about a label the user checked in the form: the rules run on the confirmed values
     * and the model answers the question in the explanation.
     */
    public ScanResponse ask(String productName, NutritionFacts nutrition, List<String> ingredients, String rawQuestion,
                            RuleProfile profile, Caller caller) {
        return ask(productName, nutrition, ingredients, rawQuestion, profile, caller, "en");
    }

    public ScanResponse ask(String productName, NutritionFacts nutrition, List<String> ingredients, String rawQuestion,
                            RuleProfile profile, Caller caller, String rawLang) {
        long t0 = System.nanoTime();
        counters.hit("ask");
        String question = guardrail.sanitizeQuestion(rawQuestion);
        if (question == null) {
            throw new GuardrailException(HttpStatus.BAD_REQUEST, "QUESTION_EMPTY", "Type a question about the label.");
        }
        List<String> ing = ingredients == null ? List.of() : ingredients.stream()
                .filter(s -> s != null && !s.isBlank()).map(String::strip).limit(80).toList();
        List<String> codes = ing.stream().flatMap(s -> E_CODE.matcher(s).results())
                .map(m -> "E" + m.group(1).toUpperCase(Locale.ROOT)).distinct().toList();
        LabelExtraction label = new LabelExtraction(true, productName == null ? "" : productName.strip(),
                nutrition, ing, codes, new FieldConfidence(1, 1, 1, 1, 1));
        List<Step> steps = new ArrayList<>();
        steps.add(new Step("GUARDRAIL", "OK question", ms(t0)));
        return complete(UUID.randomUUID().toString(), caller, label, profile, question, null, true, "MISS",
                0, 0, 0, 0, BigDecimal.ZERO, "none", steps, t0, lang(rawLang));
    }

    public ScanResponse confirm(String scanId, NutritionFacts corrected, Caller caller) {
        long t0 = System.nanoTime();
        PendingScan p = store.get(pendingKey(scanId))
                .map(s -> json.readValue(s, PendingScan.class))
                .orElseThrow(() -> new ScanNotFoundException(scanId));
        if (!p.userId().equals(caller.userId())) {
            throw new ScanNotFoundException(scanId);
        }
        counters.hit("hitl:confirmed");
        FieldConfidence verified = new FieldConfidence(1, 1, 1, 1, Math.max(p.label().confidence().ingredients(), 0.9));
        LabelExtraction label = p.label().withNutrition(corrected == null ? p.label().per100g() : corrected, verified);
        List<Step> steps = new ArrayList<>();
        steps.add(new Step("HITL_GATE", "CONFIRMED by user", 0));
        ScanResponse r = complete(p.scanId(), caller, label, p.rules(), p.question(), p.imageHash(), true,
                p.cacheStatus(), p.cacheMs(), p.llmMs(), p.promptTokens(), p.completionTokens(), p.costUsd(),
                p.extractModel(), steps, t0, lang(p.lang()));
        // Corrected values replace the low-confidence extraction for the next scan of this image.
        store.set(CanonicalHasher.extractKey(p.imageHash()),
                json.writeValueAsString(new ExtractionEntry(label, LlmGateway.Usage.none())), EXTRACT_TTL);
        return r;
    }

    private ScanResponse complete(String scanId, Caller caller, LabelExtraction label, RuleProfile profile,
                                  String question, String imageHash, boolean hitl, String extractCacheStatus,
                                  long cacheMs, long extractLlmMs, long pt, long ct, BigDecimal cost,
                                  String extractModel, List<Step> steps, long t0, String lang) {
        String itemHash = hasher.itemHash(label);
        String key = CanonicalHasher.verdictKey(itemHash, profile.ruleVersion(), props.ai().promptVersion())
                + (question == null ? "" : ":q:" + Integer.toHexString(question.toLowerCase(Locale.ROOT).hashCode()))
                + (lang.equals("en") ? "" : ":l:" + lang);

        long tv = System.nanoTime();
        SingleFlightCache.Result<VerdictBundle> vr = cache.getOrCompute(key, VERDICT_TTL,
                s -> json.readValue(s, VerdictBundle.class), json::writeValueAsString,
                () -> evaluate(label, profile, question, steps, lang));
        VerdictBundle v = vr.value();
        long verdictCacheMs = Math.max(0, ms(tv) - (vr.hit() ? 0 : v.llmMs() + v.dbMs()));

        String route = vr.hit() ? "L2_CACHE_HIT" : v.route();
        String cacheStatus = vr.hit() ? "HIT_VERDICT" : extractCacheStatus;
        steps.add(new Step("L2_VERDICT", vr.hit() ? "HIT" : "MISS", verdictCacheMs));
        counters.hit("cache:" + cacheStatus);
        counters.hit("route:" + route);

        long totalPt = pt + (vr.hit() ? 0 : v.promptTokens());
        long totalCt = ct + (vr.hit() ? 0 : v.completionTokens());
        BigDecimal totalCost = cost.add(vr.hit() ? BigDecimal.ZERO : v.costUsd());

        ScanResponse.Trace trace = new ScanResponse.Trace(route, vr.hit() ? "verdict cached for this rule version" : v.routeReason(),
                vr.hit() ? extractModel : v.modelId(), cacheStatus, profile.ruleVersion(), props.ai().promptVersion(),
                imageHash, itemHash, cacheMs + verdictCacheMs, extractLlmMs + (vr.hit() ? 0 : v.llmMs()),
                vr.hit() ? 0 : v.dbMs(), ms(t0), totalPt, totalCt, totalCost, List.copyOf(steps));

        ScanResponse response = new ScanResponse(scanId, State.COMPLETE, label.productName(), label.per100g(),
                label.ingredients(), label.confidence(), hitl, v.verdict().status(), v.verdict().triggeredRules(),
                v.additives(), v.explanation(), trace);
        audit.record(response, caller.userId(), caller.authenticated());
        return response;
    }

    private VerdictBundle evaluate(LabelExtraction label, RuleProfile profile, String question, List<Step> steps, String lang) {
        long td = System.nanoTime();
        List<AdditiveInfo> found = additives.findMatches(label.additiveCodes(), label.ingredients());
        long dbMs = ms(td);
        steps.add(new Step("HYBRID_RAG", found.size() + " additive matches", dbMs));

        long tr = System.nanoTime();
        Verdict verdict = rules.evaluate(profile, label, found);
        steps.add(new Step("RULE_ENGINE", verdict.status() + " · " + verdict.triggeredRules().size() + " rules", ms(tr)));

        QueryRouter.Route route = router.route(label, found, question);
        LlmGateway.Explanation ex = llm.explain(route.modelId(), EXPLAIN_SYSTEM, explainPrompt(label, verdict, found, question, lang));
        String explanation = enforceInvariants(verdict, ex);
        steps.add(new Step("SYNTHESIS", route.path() + " · " + ex.usage().modelId(), ex.usage().latencyMs()));

        return new VerdictBundle(verdict, found, explanation, route.path().name(), route.reason(), ex.usage().modelId(),
                ex.usage().latencyMs(), dbMs, ex.usage().promptTokens(), ex.usage().completionTokens(),
                ModelPricing.estimateUsd(route.modelId(), ex.usage().promptTokens(), ex.usage().completionTokens()));
    }

    /** Output guardrail: the model's text may explain the verdict, never overrule it. */
    static String enforceInvariants(Verdict verdict, LlmGateway.Explanation ex) {
        // Plain text only: the app shows the answer as is, so markdown emphasis would show as asterisks.
        String text = ex.text() == null ? "" : ex.text().replaceAll("(?m)\\*\\*|__|^#+\\s*", "").strip();
        if (ex.refused() || text.isEmpty()) return deterministicSummary(verdict);
        var m = CONTRADICTION.matcher(text);
        while (m.find()) {
            String claimed = m.group(3);
            if (claimed == null || !claimed.equalsIgnoreCase(verdict.status().name())) {
                return deterministicSummary(verdict);
            }
        }
        return text;
    }

    static String deterministicSummary(Verdict v) {
        List<TriggeredRule> hits = v.triggeredRules().stream().filter(r -> r.severity() != Status.PASS).toList();
        if (hits.isEmpty()) return "This product is within all of your rules.";
        return "Verdict " + v.status() + ": " + hits.stream()
                .map(r -> r.message() + " (" + r.actual() + " vs " + r.threshold() + ")")
                .collect(Collectors.joining("; ")) + ".";
    }

    private String explainPrompt(LabelExtraction label, Verdict v, List<AdditiveInfo> found, String question, String lang) {
        StringBuilder sb = new StringBuilder();
        sb.append("<verdict status=\"").append(v.status()).append("\">\n");
        v.triggeredRules().forEach(r -> sb.append("- [").append(r.severity()).append("] ").append(r.message())
                .append(" (actual ").append(r.actual()).append(", limit ").append(r.threshold()).append(")\n"));
        sb.append("</verdict>\n<label>\nproduct: ").append(label.productName())
                .append("\nper 100g: ").append(label.per100g())
                .append("\ningredients: ").append(String.join(", ", label.ingredients()))
                .append("\n</label>\n<additive_context>\n");
        found.forEach(a -> sb.append("- ").append(a.code()).append(" ").append(a.canonicalName())
                .append(" [").append(a.riskTier()).append("]: ").append(a.summary())
                .append(" (source: ").append(a.sourceCitation()).append(")\n"));
        sb.append("</additive_context>\n");
        if (question != null) sb.append("<shopper_question>").append(question).append("</shopper_question>\n");
        sb.append("<reply_language>").append(LANGUAGES.get(lang)).append("</reply_language>\n");
        return sb.toString();
    }

    private ScanResponse pendingResponse(PendingScan p, List<Step> steps, long totalMs) {
        ScanResponse.Trace trace = new ScanResponse.Trace("HITL_GATE", "low OCR confidence", p.extractModel(),
                p.cacheStatus(), p.rules().ruleVersion(), props.ai().promptVersion(), p.imageHash(), null,
                p.cacheMs(), p.llmMs(), 0, totalMs, p.promptTokens(), p.completionTokens(), p.costUsd(), List.copyOf(steps));
        return new ScanResponse(p.scanId(), State.PENDING_VERIFICATION, p.label().productName(), p.label().per100g(),
                p.label().ingredients(), p.label().confidence(), false, null, List.of(), List.of(), null, trace);
    }

    private static String pendingKey(String scanId) {
        return "pending:" + scanId;
    }

    private static long ms(long startNanos) {
        return (System.nanoTime() - startNanos) / 1_000_000;
    }

    private static String fmt(double d) {
        return String.format(Locale.ROOT, "%.2f", d);
    }
}
