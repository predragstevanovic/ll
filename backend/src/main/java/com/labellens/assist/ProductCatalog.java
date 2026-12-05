package com.labellens.assist;

import java.util.List;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * Read-only view of the shared product base (public.products): every barcode
 * any user scanned, community-verified labels and the seed set. Used by the
 * assistant to suggest swaps from the same shelf category.
 */
@Repository
public class ProductCatalog {

    private static final Logger log = LoggerFactory.getLogger(ProductCatalog.class);

    public record Product(String barcode, String name, String brand, String category, Double sugar, Double salt,
                          Double satFat, Double fat, Double kcal, String nutriscore, Integer nova) {}

    private final JdbcClient jdbc;

    public ProductCatalog(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    private static final String COLS = """
            p.barcode, p.name, p.brand, c.name_sr,
            (p.nutrition->>'sugarG')::float8, (p.nutrition->>'saltG')::float8,
            (p.nutrition->>'saturatedFatG')::float8, (p.nutrition->>'fatG')::float8,
            (p.nutrition->>'energyKcal')::float8, p.nutriscore, p.nova""";

    private static Product map(java.sql.ResultSet rs, int i) throws java.sql.SQLException {
        return new Product(rs.getString(1), rs.getString(2), rs.getString(3), rs.getString(4),
                (Double) rs.getObject(5), (Double) rs.getObject(6), (Double) rs.getObject(7), (Double) rs.getObject(8),
                (Double) rs.getObject(9), rs.getString(10), (Integer) rs.getObject(11));
    }

    /**
     * Products from the same category as {@code barcode} (or matching {@code text}) that stay within the
     * given limits, best Nutri-Score first. Empty when the database is unreachable.
     */
    public List<Product> swaps(String barcode, String text, double maxSugar, double maxSalt, double maxSatFat, int limit) {
        try {
            String where = barcode != null && !barcode.isBlank()
                    ? "p.category_id = (select category_id from products where barcode = :barcode) and p.barcode <> :barcode"
                    : "p.category_id = (select category_id from products where to_tsvector('simple', name) @@ plainto_tsquery('simple', :text) and category_id is not null group by category_id order by count(*) desc limit 1)";
            return jdbc.sql("select " + COLS + " from products p left join product_categories c on c.id = p.category_id where " + where + """
                     and coalesce((p.nutrition->>'sugarG')::float8, 0) <= :sugar
                     and coalesce((p.nutrition->>'saltG')::float8, 0) <= :salt
                     and coalesce((p.nutrition->>'saturatedFatG')::float8, 0) <= :sat
                     and p.nutrition->>'sugarG' is not null
                    order by coalesce(p.nutriscore, 'z'), p.scan_count desc
                    limit :limit""")
                    .param("barcode", barcode == null ? "" : barcode)
                    .param("text", text == null ? "" : text)
                    .param("sugar", maxSugar).param("salt", maxSalt).param("sat", maxSatFat)
                    .param("limit", Math.max(1, Math.min(limit, 10)))
                    .query(ProductCatalog::map)
                    .list();
        } catch (RuntimeException e) {
            log.warn("Product catalog unavailable: {}", e.getMessage());
            return List.of();
        }
    }

    /** Full-text search in the product base (for receipt lines and the assistant). */
    public List<Product> search(String text, int limit) {
        if (text == null || text.isBlank()) return List.of();
        try {
            return jdbc.sql("select " + COLS + """
                     from products p left join product_categories c on c.id = p.category_id
                    where to_tsvector('simple', p.name || ' ' || coalesce(p.brand, '')) @@ plainto_tsquery('simple', :text)
                    order by (p.source = 'community') desc, p.scan_count desc
                    limit :limit""")
                    .param("text", text)
                    .param("limit", Math.max(1, Math.min(limit, 10)))
                    .query(ProductCatalog::map)
                    .list();
        } catch (RuntimeException e) {
            log.warn("Product search unavailable: {}", e.getMessage());
            return List.of();
        }
    }

    public static Map<String, Object> view(Product p) {
        var m = new java.util.LinkedHashMap<String, Object>();
        m.put("barcode", p.barcode());
        m.put("name", p.name());
        if (p.brand() != null) m.put("brand", p.brand());
        if (p.category() != null) m.put("category", p.category());
        m.put("per100g", Map.of("sugar", n(p.sugar()), "salt", n(p.salt()), "satFat", n(p.satFat()), "kcal", n(p.kcal())));
        if (p.nutriscore() != null) m.put("nutriscore", p.nutriscore().toUpperCase());
        return m;
    }

    private static Object n(Double d) {
        return d == null ? "?" : Math.round(d * 10) / 10.0;
    }
}
