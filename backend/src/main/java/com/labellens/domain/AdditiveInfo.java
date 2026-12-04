package com.labellens.domain;

public record AdditiveInfo(
        String code,
        String canonicalName,
        String riskTier,
        String summary,
        String sourceCitation) {
}
