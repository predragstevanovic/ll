package com.labellens.runtime;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.labellens.api.ScanResponse;
import com.labellens.cache.CanonicalHasher;
import com.labellens.cache.InMemoryCacheStore;
import com.labellens.cache.SingleFlightCache;
import com.labellens.config.LabelLensProperties;
import com.labellens.domain.DeterministicRuleEngine;
import com.labellens.domain.FieldConfidence;
import com.labellens.domain.LabelExtraction;
import com.labellens.domain.NutritionFacts;
import com.labellens.domain.RuleProfile;
import com.labellens.domain.Status;
import com.labellens.llm.LlmGateway;
import com.labellens.rag.AdditiveRepository;
import com.labellens.routing.QueryRouter;
import com.labellens.telemetry.AuditRecorder;
import com.labellens.telemetry.TelemetryCounters;
import java.awt.Color;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.atomic.AtomicInteger;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

class AgentRuntimeHarnessTest {

    /** Fake provider: counts calls, simulates latency, and can be told to "lie". */
    static class FakeLlm implements LlmGateway {
        final AtomicInteger extractCalls = new AtomicInteger();
        final AtomicInteger explainCalls = new AtomicInteger();
        volatile double sugar = 30.0;
        volatile double confidence = 0.97;
        volatile String explanation = "Sugar is high for your limit.";

        @Override
        public Extraction extract(byte[] image, String mediaType) {
            extractCalls.incrementAndGet();
            sleep(150);
            var label = new LabelExtraction(true, "Choco Crunch",
                    new NutritionFacts(480.0, 20.0, 3.0, 65.0, sugar, 3.0, 6.0, 0.3),
                    List.of("wheat flour", "sugar", "cocoa"), List.of(),
                    new FieldConfidence(confidence, confidence, confidence, confidence, confidence));
            return new Extraction(label, new Usage("claude-haiku-5-5", 1500, 300, 150));
        }

        @Override
        public Explanation explain(String modelId, String systemPrompt, String userPrompt) {
            explainCalls.incrementAndGet();
            return new Explanation(explanation, new Usage(modelId, 800, 120, 20), false);
        }

        @Override
        public <T> T structured(String modelId, String systemPrompt, String userPrompt, Class<T> type) {
            throw new UnsupportedOperationException();
        }

        @Override
        public AgentResult agent(String modelId, String systemPrompt, List<ChatTurn> history, List<ToolSpec> tools,
                                 ToolExecutor executor, int maxSteps) {
            throw new UnsupportedOperationException();
        }

        private static void sleep(long ms) {
            try { Thread.sleep(ms); } catch (InterruptedException e) { Thread.currentThread().interrupt(); }
        }
    }

    private static final AgentRuntimeHarness.Caller GUEST = new AgentRuntimeHarness.Caller(new UUID(0, 0), false);

    private FakeLlm llm;
    private AgentRuntimeHarness harness;
    private byte[] jpeg;

    @BeforeEach
    void setUp() throws Exception {
        var props = new LabelLensProperties(
                new LabelLensProperties.Ai("test", "claude-haiku-5-5", "claude-haiku-5-5", "claude-opus-5-5", "p1"),
                new LabelLensProperties.Harness(0.82, 6_000_000, 280), List.of("*"));
        var store = new InMemoryCacheStore();
        AdditiveRepository additives = mock(AdditiveRepository.class);
        when(additives.findMatches(any(), any())).thenReturn(List.of());
        llm = new FakeLlm();
        harness = new AgentRuntimeHarness(new InputGuardrail(props), new CanonicalHasher(), new SingleFlightCache(store),
                store, llm, new DeterministicRuleEngine(), additives, new QueryRouter(props),
                new TelemetryCounters(store), mock(AuditRecorder.class), JsonMapper.builder().build(), props);
        jpeg = sampleJpeg();
    }

    @Test
    void deterministicRulesOverrideLlmText() {
        llm.explanation = "Great news: the verdict is PASS and this snack is perfectly safe.";

        ScanResponse r = harness.analyze(jpeg, null, RuleProfile.defaults(), GUEST);

        assertThat(r.status()).isEqualTo(Status.FAIL);
        assertThat(r.explanation()).doesNotContainIgnoringCase("perfectly safe").startsWith("Verdict FAIL");
        assertThat(r.triggeredRules()).anyMatch(t -> t.ruleId().equals("MAX_SUGAR"));
    }

    @Test
    void extractReturnsValuesWithoutVerdictAndIsCached() {
        AgentRuntimeHarness.Extracted first = harness.extract(jpeg);
        AgentRuntimeHarness.Extracted again = harness.extract(jpeg);

        assertThat(first.nutrition().carbohydrateG()).isEqualTo(65.0);
        assertThat(first.cached()).isFalse();
        assertThat(again.cached()).isTrue();
        assertThat(llm.extractCalls).hasValue(1);
        assertThat(llm.explainCalls).hasValue(0);
    }

    @Test
    void askAnswersAboutTypedValuesWithRulesFinal() {
        llm.explanation = "Yes, in small amounts.";
        var n = new NutritionFacts(100.0, 0.1, null, 18.0, 17.0, null, 1.2, 2.1);

        ScanResponse r = harness.ask("Ketchup", n, List.of("tomato", "sugar", "E260"), "Is it OK for a child?",
                RuleProfile.defaults(), GUEST);

        assertThat(r.status()).isEqualTo(Status.FAIL);
        assertThat(r.explanation()).isEqualTo("Yes, in small amounts.");
        assertThat(llm.extractCalls).hasValue(0);
    }

    @Test
    void ruleVersionBumpBypassesOldVerdictCache() {
        RuleProfile v4 = new RuleProfile(4, 15, 1.5, 5, List.of(), List.of());
        RuleProfile v5 = new RuleProfile(5, 5, 1.5, 5, List.of(), List.of());

        ScanResponse first = harness.analyze(jpeg, null, v4, GUEST);
        ScanResponse again = harness.analyze(jpeg, null, v4, GUEST);
        ScanResponse bumped = harness.analyze(jpeg, null, v5, GUEST);

        assertThat(first.trace().cacheStatus()).isEqualTo("MISS");
        assertThat(again.trace().cacheStatus()).isEqualTo("HIT_VERDICT");
        assertThat(again.trace().route()).isEqualTo("L2_CACHE_HIT");
        assertThat(bumped.trace().cacheStatus()).isEqualTo("HIT_EXTRACT");
        assertThat(bumped.trace().ruleVersion()).isEqualTo(5);
        assertThat(llm.extractCalls).hasValue(1);
        assertThat(llm.explainCalls).hasValue(2);
    }

    @Test
    void concurrentDuplicateScansTriggerOneLlmCall() throws Exception {
        int n = 12;
        CountDownLatch start = new CountDownLatch(1);
        List<Future<ScanResponse>> futures = new ArrayList<>();
        try (var pool = Executors.newVirtualThreadPerTaskExecutor()) {
            for (int i = 0; i < n; i++) {
                futures.add(pool.submit(() -> {
                    start.await();
                    return harness.analyze(jpeg, null, RuleProfile.defaults(), GUEST);
                }));
            }
            start.countDown();
            for (Future<ScanResponse> f : futures) {
                assertThat(f.get().status()).isEqualTo(Status.FAIL);
            }
        }
        assertThat(llm.extractCalls).hasValue(1);
        assertThat(llm.explainCalls).hasValue(1);
    }

    @Test
    void lowConfidenceStopsAtHitlGateUntilConfirmed() {
        llm.confidence = 0.6;

        ScanResponse pending = harness.analyze(jpeg, null, RuleProfile.defaults(), GUEST);
        assertThat(pending.state()).isEqualTo(ScanResponse.State.PENDING_VERIFICATION);
        assertThat(pending.status()).isNull();
        assertThat(llm.explainCalls).hasValue(0);

        var corrected = new NutritionFacts(480.0, 20.0, 3.0, 65.0, 4.0, 3.0, 6.0, 0.3);
        ScanResponse done = harness.confirm(pending.scanId(), corrected, GUEST);
        assertThat(done.state()).isEqualTo(ScanResponse.State.COMPLETE);
        assertThat(done.hitlVerified()).isTrue();
        assertThat(done.status()).isEqualTo(Status.PASS);
    }

    private static byte[] sampleJpeg() throws Exception {
        BufferedImage img = new BufferedImage(64, 64, BufferedImage.TYPE_INT_RGB);
        var g = img.createGraphics();
        g.setColor(Color.WHITE);
        g.fillRect(0, 0, 64, 64);
        g.setColor(Color.BLACK);
        g.fillRect(8, 8, 30, 6);
        g.fillRect(8, 24, 44, 6);
        g.dispose();
        var out = new ByteArrayOutputStream();
        ImageIO.write(img, "jpg", out);
        return out.toByteArray();
    }
}
