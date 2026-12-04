package com.labellens.routing;

import com.labellens.config.LabelLensProperties;
import com.labellens.domain.AdditiveInfo;
import com.labellens.domain.LabelExtraction;
import java.util.List;
import org.springframework.stereotype.Service;

/** Picks the cheapest model that can answer well. */
@Service
public class QueryRouter {

    public enum Path { FAST_PATH, REASONING_PATH }

    public record Route(Path path, String modelId, String reason) {}

    static final int COMPLEX_INGREDIENT_COUNT = 15;
    static final int COMPLEX_ADDITIVE_COUNT = 3;

    private final LabelLensProperties.Ai ai;

    public QueryRouter(LabelLensProperties props) {
        this.ai = props.ai();
    }

    public Route route(LabelExtraction label, List<AdditiveInfo> additives, String question) {
        long flagged = additives.stream().filter(a -> !"LOW".equals(a.riskTier())).count();
        if (question != null && !question.isBlank()) {
            return new Route(Path.REASONING_PATH, ai.reasoningModel(), "user question needs synthesis");
        }
        if (flagged >= COMPLEX_ADDITIVE_COUNT) {
            return new Route(Path.REASONING_PATH, ai.reasoningModel(), flagged + " flagged additives interact");
        }
        if (label.ingredients().size() >= COMPLEX_INGREDIENT_COUNT) {
            return new Route(Path.REASONING_PATH, ai.reasoningModel(), "long ingredient list");
        }
        return new Route(Path.FAST_PATH, ai.fastModel(), "simple label");
    }
}
