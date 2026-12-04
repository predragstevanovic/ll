package com.labellens.domain;

/** Deterministic verdict severity. Ordered: a higher ordinal always wins. */
public enum Status {
    PASS, WARN, FAIL;

    public Status max(Status other) {
        return other.ordinal() > ordinal() ? other : this;
    }
}
