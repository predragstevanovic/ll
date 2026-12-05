package com.labellens.llm;

/** Active when no ANTHROPIC_API_KEY is configured: the API reports it instead of crashing. */
public class DisabledLlmGateway implements LlmGateway {

    @Override
    public Extraction extract(byte[] image, String mediaType) {
        throw new LlmException("AI provider not configured: set ANTHROPIC_API_KEY on the backend");
    }

    @Override
    public <T> T structured(String modelId, String systemPrompt, String userPrompt, Class<T> type) {
        throw new LlmException("AI provider not configured: set ANTHROPIC_API_KEY on the backend");
    }

    @Override
    public AgentResult agent(String modelId, String systemPrompt, java.util.List<ChatTurn> history,
                             java.util.List<ToolSpec> tools, ToolExecutor executor, int maxSteps) {
        throw new LlmException("AI provider not configured: set ANTHROPIC_API_KEY on the backend");
    }

    @Override
    public Explanation explain(String modelId, String systemPrompt, String userPrompt) {
        return new Explanation("", Usage.none(), true);
    }
}
