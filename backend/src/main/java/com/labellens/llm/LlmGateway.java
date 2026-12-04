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

    Explanation explain(String modelId, String systemPrompt, String userPrompt);
}
