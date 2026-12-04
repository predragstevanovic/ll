package com.labellens.runtime;

import java.util.UUID;
import org.springframework.security.core.Authentication;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;

public final class Callers {

    /** All guests share one identity; pending scan ids are random UUIDs, so they stay unguessable. */
    public static final UUID GUEST = new UUID(0, 0);

    private Callers() {}

    public static AgentRuntimeHarness.Caller from(Authentication auth) {
        if (auth instanceof JwtAuthenticationToken jwt) {
            return new AgentRuntimeHarness.Caller(UUID.fromString(jwt.getToken().getSubject()), true);
        }
        return new AgentRuntimeHarness.Caller(GUEST, false);
    }
}
