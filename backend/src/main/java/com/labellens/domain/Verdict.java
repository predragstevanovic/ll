package com.labellens.domain;

import java.util.List;

public record Verdict(Status status, List<TriggeredRule> triggeredRules) {
    public Verdict {
        triggeredRules = List.copyOf(triggeredRules);
    }
}
