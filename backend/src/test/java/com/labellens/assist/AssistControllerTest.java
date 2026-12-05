package com.labellens.assist;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.labellens.cache.InMemoryCacheStore;
import com.labellens.config.LabelLensProperties;
import com.labellens.llm.LlmGateway;
import com.labellens.runtime.GuardrailException;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import tools.jackson.databind.json.JsonMapper;

class AssistControllerTest {

    /** Plays a scripted agent: calls the tools it is told to, records their results, then answers. */
    static class ScriptedLlm implements LlmGateway {
        final List<String> results = new ArrayList<>();
        String systemSeen;

        @Override public Extraction extract(byte[] image, String mediaType) { throw new UnsupportedOperationException(); }

        @Override public Explanation explain(String modelId, String systemPrompt, String userPrompt) {
            return new Explanation("**Dobra nedelja.** Manje soli.", new Usage(modelId, 10, 5, 1), false);
        }

        @Override @SuppressWarnings("unchecked")
        public <T> T structured(String modelId, String systemPrompt, String userPrompt, Class<T> type) {
            return (T) new AssistController.ReceiptLines(List.of(new AssistController.ReceiptLine(0, true, "majonez", "Dijamant", "meals")));
        }

        @Override
        public AgentResult agent(String modelId, String systemPrompt, List<ChatTurn> history, List<ToolSpec> tools,
                                 ToolExecutor executor, int maxSteps) {
            systemSeen = systemPrompt;
            results.add(executor.run("search_items", Map.of("status", "FAIL", "sort_by", "sugar")));
            results.add(executor.run("totals", Map.of()));
            results.add(executor.run("find_swaps", Map.of("item_id", "ean:1")));
            results.add(executor.run("add_to_shopping_list", Map.of("items", List.of("jogurt", "ovsene pahuljice"))));
            return new AgentResult("Najviše šećera ima **Nutella**.", List.of(new AgentStep("search_items", Map.of("status", "FAIL"))),
                    new Usage(modelId, 100, 20, 5), false);
        }
    }

    private static final LabelLensProperties PROPS = new LabelLensProperties(
            new LabelLensProperties.Ai("test", "claude-haiku-5-5", "claude-haiku-5-5", "claude-opus-5-5", "p1"),
            new LabelLensProperties.Harness(0.82, 6_000_000, 280), List.of());

    private static JwtAuthenticationToken user() {
        Jwt jwt = Jwt.withTokenValue("t").header("alg", "none").subject(UUID.randomUUID().toString()).build();
        return new JwtAuthenticationToken(jwt);
    }

    private static AssistController.Item item(String id, String name, String status, double sugar) {
        return new AssistController.Item(id, name, null, id.replace("ean:", ""), "Main", null, status, List.of("Šećer: " + sugar + " g"),
                Map.of("sugarG", sugar, "saltG", 0.1), null, null, List.of("E322"), List.of(), "2026-12-0" + (int) (sugar % 9 + 1), null, null);
    }

    @Test
    void assistantRunsToolsOverTheUsersOwnProductsAndReturnsListActions() {
        var llm = new ScriptedLlm();
        var c = new AssistController(llm, PROPS, new InMemoryCacheStore(), new ProductCatalog(null), JsonMapper.builder().build());
        var ctx = new AssistController.Context(List.of(item("ean:1", "Nutella", "FAIL", 56.3), item("ean:2", "Jogurt", "PASS", 4.0),
                item("ean:3", "Keks", "FAIL", 30.0)), List.of("Main"), "Main", Map.of("maxSugarPer100g", 10), List.of(), List.of());
        c.assistantEnabled = true;
        var res = c.chat(new AssistController.ChatRequest(List.of(new LlmGateway.ChatTurn("user", "Šta ima najviše šećera?")), ctx, "sr"), user());

        assertThat(llm.results.get(0)).contains("\"total\":2").contains("Nutella").doesNotContain("Jogurt");
        assertThat(llm.results.get(0).indexOf("Nutella")).isLessThan(llm.results.get(0).indexOf("Keks"));
        assertThat(llm.results.get(1)).contains("\"products\":3");
        assertThat(llm.results.get(2)).contains("\"swaps\":[]"); // no database in the test: empty, not an error
        assertThat(res.actions()).singleElement().satisfies(a -> assertThat(a.items()).containsExactly("jogurt", "ovsene pahuljice"));
        assertThat(res.reply()).isEqualTo("Najviše šećera ima Nutella.");
        assertThat(llm.systemSeen).contains("Serbian");
    }

    @Test
    void assistantNeedsSignIn() {
        var c = new AssistController(new ScriptedLlm(), PROPS, new InMemoryCacheStore(), new ProductCatalog(null), JsonMapper.builder().build());
        var req = new AssistController.ChatRequest(List.of(new LlmGateway.ChatTurn("user", "hi")), null, "en");
        c.assistantEnabled = true;
        assertThatThrownBy(() -> c.chat(req, new UsernamePasswordAuthenticationToken("x", "y")))
                .isInstanceOf(GuardrailException.class);
    }

    @Test
    void assistantIsOffByDefaultAndNeverCallsTheModel() {
        var llm = new ScriptedLlm();
        var c = new AssistController(llm, PROPS, new InMemoryCacheStore(), new ProductCatalog(null), JsonMapper.builder().build());
        var req = new AssistController.ChatRequest(List.of(new LlmGateway.ChatTurn("user", "hi")), null, "sr");
        assertThatThrownBy(() -> c.chat(req, user()))
                .isInstanceOf(GuardrailException.class).hasMessageContaining("turned off");
        assertThat(llm.results).isEmpty();
    }

    @Test
    void weeklySummaryIsPlainTextAndCached() {
        var c = new AssistController(new ScriptedLlm(), PROPS, new InMemoryCacheStore(), new ProductCatalog(null), JsonMapper.builder().build());
        var req = new AssistController.SummaryRequest(Map.of("products", 12, "passRate", 0.5), "sr");
        var first = c.weekly(req);
        assertThat(first.text()).isEqualTo("Dobra nedelja. Manje soli.");
        assertThat(first.cached()).isFalse();
        assertThat(c.weekly(req).cached()).isTrue();
    }
}
