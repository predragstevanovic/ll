package com.labellens.profile;

import com.labellens.domain.RuleProfile;
import java.sql.Array;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.Arrays;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
public class ProfileRepository {

    private static final Logger log = LoggerFactory.getLogger(ProfileRepository.class);

    private static final String COLUMNS = """
            rule_version, max_sugar_per_100g, max_salt_per_100g, max_sat_fat_per_100g,
            excluded_ingredients, dietary_tags""";

    private final JdbcClient jdbc;

    public ProfileRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public Optional<RuleProfile> find(UUID userId) {
        try {
            return jdbc.sql("select " + COLUMNS + " from user_profiles where user_id = :id")
                    .param("id", userId)
                    .query(ProfileRepository::map)
                    .optional();
        } catch (RuntimeException e) {
            log.warn("Profile lookup unavailable, falling back to client rules: {}", e.getMessage());
            return Optional.empty();
        }
    }

    /** Upsert; the DB trigger bumps rule_version when any rule actually changed. */
    public RuleProfile save(UUID userId, RuleProfile r) {
        return jdbc.sql("""
                insert into user_profiles (user_id, max_sugar_per_100g, max_salt_per_100g, max_sat_fat_per_100g,
                    excluded_ingredients, dietary_tags)
                values (:id, :sugar, :salt, :fat, :excluded, :tags)
                on conflict (user_id) do update set
                    max_sugar_per_100g = excluded.max_sugar_per_100g,
                    max_salt_per_100g = excluded.max_salt_per_100g,
                    max_sat_fat_per_100g = excluded.max_sat_fat_per_100g,
                    excluded_ingredients = excluded.excluded_ingredients,
                    dietary_tags = excluded.dietary_tags
                returning """ + " " + COLUMNS)
                .param("id", userId)
                .param("sugar", r.maxSugarPer100g())
                .param("salt", r.maxSaltPer100g())
                .param("fat", r.maxSatFatPer100g())
                .param("excluded", r.excludedIngredients().toArray(String[]::new))
                .param("tags", r.dietaryTags().toArray(String[]::new))
                .query(ProfileRepository::map)
                .single();
    }

    private static RuleProfile map(ResultSet rs, int row) throws SQLException {
        return new RuleProfile(rs.getInt(1), rs.getDouble(2), rs.getDouble(3), rs.getDouble(4),
                strings(rs.getArray(5)), strings(rs.getArray(6)));
    }

    private static List<String> strings(Array a) throws SQLException {
        return a == null ? List.of() : Arrays.asList((String[]) a.getArray());
    }
}
