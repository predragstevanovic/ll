package com.labellens.runtime;

import com.labellens.api.ScanResponse;
import com.labellens.cache.CanonicalHasher;
import com.labellens.domain.NutritionFacts;
import com.labellens.domain.RuleProfile;
import com.labellens.profile.ProfileRepository;
import com.labellens.telemetry.AuditRecorder;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;
import java.io.IOException;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import tools.jackson.databind.json.JsonMapper;

@RestController
@RequestMapping("/api/v1/scans")
public class ScanController {

    public record ConfirmRequest(NutritionFacts nutrition) {}

    public record FeedbackRequest(@Min(-1) @Max(1) int value, @Size(max = 500) String note) {}

    private final AgentRuntimeHarness harness;
    private final ProfileRepository profiles;
    private final CanonicalHasher hasher;
    private final AuditRecorder audit;
    private final JsonMapper json;

    public ScanController(AgentRuntimeHarness harness, ProfileRepository profiles, CanonicalHasher hasher,
                          AuditRecorder audit, JsonMapper json) {
        this.harness = harness;
        this.profiles = profiles;
        this.hasher = hasher;
        this.audit = audit;
        this.json = json;
    }

    @PostMapping(value = "/analyze", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<ScanResponse> analyze(@RequestPart("image") MultipartFile image,
                                                @RequestPart(value = "question", required = false) String question,
                                                @RequestPart(value = "rules", required = false) String rulesJson,
                                                @RequestPart(value = "lang", required = false) String lang,
                                                Authentication auth) throws IOException {
        var caller = Callers.from(auth);
        RuleProfile rules = resolveRules(caller, rulesJson);
        ScanResponse r = harness.analyze(image.getBytes(), question, rules, caller, lang);
        return respond(r);
    }

    /** Vision extraction only: the "snap the label" form fills itself and the user checks it. */
    @PostMapping(value = "/extract", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public AgentRuntimeHarness.Extracted extract(@RequestPart("image") MultipartFile image) throws IOException {
        return harness.extract(image.getBytes());
    }

    public record AskRequest(@Size(max = 120) String productName, NutritionFacts nutrition,
                             @Size(max = 80) List<String> ingredients, @Size(max = 500) String question,
                             RuleProfile rules, @Size(max = 8) String lang) {}

    /** A question about a label the user typed or checked; the answer comes back as the explanation. */
    @PostMapping("/ask")
    public ScanResponse ask(@Valid @RequestBody AskRequest body, Authentication auth) {
        var caller = Callers.from(auth);
        RuleProfile rules = resolveRules(caller, body.rules() == null ? null : json.writeValueAsString(body.rules()));
        return harness.ask(body.productName(), body.nutrition() == null ? NutritionFacts.empty() : body.nutrition(),
                body.ingredients(), body.question(), rules, caller, body.lang());
    }

    @PostMapping("/{scanId}/confirm")
    public ResponseEntity<ScanResponse> confirm(@PathVariable String scanId, @RequestBody ConfirmRequest body,
                                                Authentication auth) {
        return respond(harness.confirm(scanId, body.nutrition(), Callers.from(auth)));
    }

    @PostMapping("/{scanId}/feedback")
    public Map<String, Boolean> feedback(@PathVariable UUID scanId, @Valid @RequestBody FeedbackRequest body,
                                         Authentication auth) {
        if (body.value() == 0) return Map.of("stored", false);
        var caller = Callers.from(auth);
        return Map.of("stored", caller.authenticated() && audit.feedback(scanId, caller.userId(), body.value(), body.note()));
    }

    private RuleProfile resolveRules(AgentRuntimeHarness.Caller caller, String rulesJson) {
        if (caller.authenticated()) {
            var stored = profiles.find(caller.userId());
            if (stored.isPresent()) return stored.get();
        }
        if (rulesJson == null || rulesJson.isBlank()) return RuleProfile.defaults();
        RuleProfile sent = json.readValue(rulesJson, RuleProfile.class);
        // Guests have no DB rule_version: derive one from the rule content so edits bypass old verdicts.
        return new RuleProfile(hasher.ruleFingerprint(sent), sent.maxSugarPer100g(), sent.maxSaltPer100g(),
                sent.maxSatFatPer100g(), sent.excludedIngredients(), sent.dietaryTags());
    }

    private static ResponseEntity<ScanResponse> respond(ScanResponse r) {
        HttpStatus status = r.state() == ScanResponse.State.PENDING_VERIFICATION ? HttpStatus.ACCEPTED : HttpStatus.OK;
        return ResponseEntity.status(status)
                .header("X-Cache", r.trace().cacheStatus())
                .header("X-Route", r.trace().route())
                .body(r);
    }
}
