package com.labellens.cache;

import com.labellens.domain.LabelExtraction;
import com.labellens.domain.NutritionFacts;
import com.labellens.domain.RuleProfile;
import java.awt.Image;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Arrays;
import java.util.HexFormat;
import java.util.List;
import java.util.Locale;
import java.util.stream.Collectors;
import javax.imageio.ImageIO;
import org.springframework.stereotype.Component;

/** Content-addressed keys that survive re-photographing the same product. */
@Component
public class CanonicalHasher {

    /**
     * 64-bit difference hash: two photos of the same label produce the same (or a
     * near) hash even though their bytes differ. Falls back to SHA-256 for
     * formats ImageIO cannot decode (e.g. WebP without a plugin).
     */
    public String imageHash(byte[] image) {
        try {
            BufferedImage src = ImageIO.read(new ByteArrayInputStream(image));
            if (src == null) return "sha:" + sha256(image).substring(0, 32);
            BufferedImage small = new BufferedImage(9, 8, BufferedImage.TYPE_BYTE_GRAY);
            small.getGraphics().drawImage(src.getScaledInstance(9, 8, Image.SCALE_AREA_AVERAGING), 0, 0, null);
            long bits = 0;
            for (int y = 0; y < 8; y++) {
                for (int x = 0; x < 8; x++) {
                    int left = small.getRaster().getSample(x, y, 0);
                    int right = small.getRaster().getSample(x + 1, y, 0);
                    bits = (bits << 1) | (left > right ? 1 : 0);
                }
            }
            return "dh:" + HexFormat.of().toHexDigits(bits);
        } catch (IOException e) {
            return "sha:" + sha256(image).substring(0, 32);
        }
    }

    /** Hash of the normalized extraction — identical products map to one verdict key. */
    public String itemHash(LabelExtraction x) {
        NutritionFacts n = x.per100g();
        String canonical = String.join("|",
                norm(x.productName()),
                // Arrays.asList, not List.of: a value missing on the label is null and List.of rejects nulls.
                Arrays.asList(n.energyKcal(), n.fatG(), n.saturatedFatG(), n.carbohydrateG(),
                        n.sugarG(), n.fiberG(), n.proteinG(), n.saltG()).stream()
                        .map(v -> v == null ? "-" : String.format(Locale.ROOT, "%.1f", v))
                        .collect(Collectors.joining(",")),
                x.ingredients().stream().map(CanonicalHasher::norm).sorted().collect(Collectors.joining(",")),
                x.additiveCodes().stream().map(CanonicalHasher::norm).sorted().collect(Collectors.joining(",")));
        return sha256(canonical.getBytes(StandardCharsets.UTF_8));
    }

    /** Stable version for guest rules sent by the client (no DB-backed rule_version). */
    public int ruleFingerprint(RuleProfile r) {
        String s = String.format(Locale.ROOT, "%.2f|%.2f|%.2f|%s|%s",
                r.maxSugarPer100g(), r.maxSaltPer100g(), r.maxSatFatPer100g(),
                r.excludedIngredients().stream().map(CanonicalHasher::norm).sorted().toList(),
                r.dietaryTags().stream().map(CanonicalHasher::norm).sorted().toList());
        return Math.abs(s.hashCode());
    }

    public static String verdictKey(String itemHash, int ruleVersion, String promptVersion) {
        return "verdict:" + itemHash + ":rv:" + ruleVersion + ":pv:" + promptVersion;
    }

    public static String extractKey(String imageHash) {
        return "extract:" + imageHash;
    }

    private static String norm(String s) {
        return s == null ? "" : s.trim().toLowerCase(Locale.ROOT).replaceAll("\\s+", " ");
    }

    static String sha256(byte[] data) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(data));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
