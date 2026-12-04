package com.labellens.config;

import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "labellens")
public record LabelLensProperties(Ai ai, Harness harness, List<String> corsOrigins) {

    public record Ai(String apiKey, String extractionModel, String fastModel, String reasoningModel,
                     String promptVersion) {}

    public record Harness(double hitlConfidenceThreshold, long maxImageBytes, int maxQuestionChars) {}
}
