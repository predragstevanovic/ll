package com.labellens.rag;

import com.labellens.domain.AdditiveInfo;
import java.util.List;
import java.util.Locale;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * Hybrid additive retrieval. Exact E-number / name matching runs first and is
 * deterministic; {@code match_additives()} (pgvector) is available in the
 * schema for semantic lookup once an embedding provider fills the vectors.
 */
@Repository
public class AdditiveRepository {

    private static final Logger log = LoggerFactory.getLogger(AdditiveRepository.class);

    private final JdbcClient jdbc;

    public AdditiveRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public List<AdditiveInfo> findMatches(List<String> codes, List<String> ingredients) {
        if (codes.isEmpty() && ingredients.isEmpty()) return List.of();
        String[] codeArr = codes.stream().map(c -> c.toUpperCase(Locale.ROOT)).toArray(String[]::new);
        String[] nameArr = ingredients.stream().map(i -> i.toLowerCase(Locale.ROOT).trim()).toArray(String[]::new);
        try {
            return jdbc.sql("""
                    select code, canonical_name, risk_tier, summary, source_citation
                    from additive_knowledge
                    where code = any(:codes) or lower(canonical_name) = any(:names)
                    order by case risk_tier when 'HIGH' then 0 when 'MODERATE' then 1 else 2 end, code
                    """)
                    .param("codes", codeArr)
                    .param("names", nameArr)
                    .query((rs, i) -> new AdditiveInfo(rs.getString(1), rs.getString(2), rs.getString(3),
                            rs.getString(4), rs.getString(5)))
                    .list();
        } catch (RuntimeException e) {
            // Supabase free tier may be paused / waking up: degrade to "no RAG context".
            log.warn("Additive lookup unavailable: {}", e.getMessage());
            return List.of();
        }
    }
}
