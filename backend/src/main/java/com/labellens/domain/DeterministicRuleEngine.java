package com.labellens.domain;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import org.springframework.stereotype.Component;

/**
 * Pure, side-effect-free evaluation of a label against the user's rules.
 * The LLM never decides PASS / WARN / FAIL — this class does.
 */
@Component
public class DeterministicRuleEngine {

    /** A value above this fraction of the limit is a WARN ("close to the limit"). */
    static final double WARN_RATIO = 0.8;

    private static final Map<String, Set<String>> DIETARY_TAG_TERMS = Map.of(
            "VEGAN", Set.of("milk", "whey", "casein", "lactose", "butter", "cream", "cheese", "egg",
                    "honey", "gelatin", "gelatine", "beef", "pork", "chicken", "fish", "anchovy",
                    "e120", "carmine", "e441", "e542", "e904", "shellac"),
            "VEGETARIAN", Set.of("gelatin", "gelatine", "beef", "pork", "chicken", "fish", "anchovy",
                    "e120", "carmine", "e441", "e542", "rennet"),
            "GLUTEN_FREE", Set.of("wheat", "barley", "rye", "spelt", "gluten", "malt", "semolina", "triticale"),
            "LACTOSE_FREE", Set.of("milk", "lactose", "whey", "cream", "butter", "cheese", "milk powder"));

    public Verdict evaluate(RuleProfile rules, LabelExtraction label, List<AdditiveInfo> additives) {
        List<TriggeredRule> fired = new ArrayList<>();
        NutritionFacts n = label.per100g();

        threshold(fired, "MAX_SUGAR", "Sugar", n.sugarG(), rules.maxSugarPer100g());
        threshold(fired, "MAX_SALT", "Salt", n.saltG(), rules.maxSaltPer100g());
        threshold(fired, "MAX_SAT_FAT", "Saturated fat", n.saturatedFatG(), rules.maxSatFatPer100g());

        List<String> haystack = normalized(label.ingredients(), label.additiveCodes());

        for (String excluded : rules.excludedIngredients()) {
            String term = excluded.toLowerCase(Locale.ROOT).trim();
            if (!term.isEmpty() && containsTerm(haystack, term)) {
                fired.add(new TriggeredRule("EXCLUDED_INGREDIENT", Status.FAIL,
                        "Contains excluded ingredient: " + excluded, excluded, "excluded"));
            }
        }

        for (String tag : rules.dietaryTags()) {
            Set<String> forbidden = DIETARY_TAG_TERMS.get(tag.toUpperCase(Locale.ROOT));
            if (forbidden == null) continue;
            forbidden.stream()
                    .filter(term -> containsTerm(haystack, term))
                    .sorted()
                    .findFirst()
                    .ifPresent(term -> fired.add(new TriggeredRule("DIETARY_" + tag.toUpperCase(Locale.ROOT),
                            Status.FAIL, "Not compatible with " + tag + ": contains " + term, term, tag)));
        }

        for (AdditiveInfo additive : additives) {
            switch (additive.riskTier()) {
                case "HIGH" -> fired.add(new TriggeredRule("HIGH_RISK_ADDITIVE", Status.WARN,
                        additive.code() + " " + additive.canonicalName() + " is a high-risk additive",
                        additive.code(), "risk tier HIGH"));
                case "MODERATE" -> fired.add(new TriggeredRule("MODERATE_ADDITIVE", Status.PASS,
                        additive.code() + " " + additive.canonicalName() + " — moderate concern",
                        additive.code(), "risk tier MODERATE"));
                default -> { /* LOW: informational only, not a rule hit */ }
            }
        }

        Status status = fired.stream().map(TriggeredRule::severity).reduce(Status.PASS, Status::max);
        return new Verdict(status, fired);
    }

    private static void threshold(List<TriggeredRule> fired, String id, String label, Double actual, double max) {
        String limit = fmt(max) + " g/100g";
        if (actual == null) {
            fired.add(new TriggeredRule(id, Status.WARN, label + " not declared on label", "n/a", limit));
        } else if (actual > max) {
            fired.add(new TriggeredRule(id, Status.FAIL, label + " exceeds your limit", fmt(actual) + " g", limit));
        } else if (actual > max * WARN_RATIO) {
            fired.add(new TriggeredRule(id, Status.WARN, label + " is close to your limit", fmt(actual) + " g", limit));
        }
    }

    private static List<String> normalized(List<String> ingredients, List<String> codes) {
        List<String> all = new ArrayList<>(ingredients.size() + codes.size());
        ingredients.forEach(i -> all.add(i.toLowerCase(Locale.ROOT)));
        codes.forEach(c -> all.add(c.toLowerCase(Locale.ROOT).replace(" ", "")));
        return all;
    }

    /** Whole-word match so "egg" does not match "eggplant" and "malt" does not match "maltodextrin". */
    private static boolean containsTerm(List<String> haystack, String term) {
        String pattern = "(^|[^\\p{L}\\p{N}])" + java.util.regex.Pattern.quote(term) + "($|[^\\p{L}\\p{N}])";
        java.util.regex.Pattern p = java.util.regex.Pattern.compile(pattern);
        return haystack.stream().anyMatch(s -> p.matcher(s).find());
    }

    private static String fmt(double v) {
        return String.format(Locale.ROOT, "%.1f", v);
    }
}
