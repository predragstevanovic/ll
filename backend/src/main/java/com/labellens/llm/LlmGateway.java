package com.labellens.llm;

import com.labellens.domain.LabelExtraction;

/**
 * Provider port. The harness only depends on this interface, so the vision /
 * reasoning provider can be swapped without touching domain or runtime code.
 */
public interface LlmGateway {

    record Usage(String modelId, long promptTokens, long completionTokens, long latencyMs) {
        public static Usage none() { return new Usage("none", 0, 0, 0); }
    }

    record Extraction(LabelExtraction label, Usage usage) {}

    record Explanation(String text, Usage usage, boolean refused) {}

    Extraction extract(byte[] image, String mediaType);

    /** Typed JSON answer (structured outputs): the schema is derived from {@code type}. */
    <T> T structured(String modelId, String systemPrompt, String userPrompt, Class<T> type);

    /** One tool the agent may call; {@code schema} is a JSON Schema object (properties + required). */
    record ToolSpec(String name, String description, java.util.Map<String, Object> properties, java.util.List<String> required) {}

    /** Runs a tool call on our side; returns the result text (JSON) shown to the model. */
    @FunctionalInterface
    interface ToolExecutor { String run(String tool, java.util.Map<String, Object> input); }

    record ChatTurn(String role, String text) {}

    record AgentStep(String tool, java.util.Map<String, Object> input) {}

    record AgentResult(String text, java.util.List<AgentStep> steps, Usage usage, boolean refused) {}

    /** Manual tool-use loop: the model calls our tools until it answers (or {@code maxSteps} is reached). */
    AgentResult agent(String modelId, String systemPrompt, java.util.List<ChatTurn> history, java.util.List<ToolSpec> tools,
                      ToolExecutor executor, int maxSteps);

    Explanation explain(String modelId, String systemPrompt, String userPrompt);
}
