package com.labellens.domain;

/** One rule that fired, with the exact numbers that made it fire. */
public record TriggeredRule(
        String ruleId,
        Status severity,
        String message,
        String actual,
        String threshold) {
}
