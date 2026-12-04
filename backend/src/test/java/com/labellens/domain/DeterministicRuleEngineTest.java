package com.labellens.domain;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import org.junit.jupiter.api.Test;

class DeterministicRuleEngineTest {

    private final DeterministicRuleEngine engine = new DeterministicRuleEngine();

    private static LabelExtraction label(Double sugar, Double salt, Double satFat, List<String> ingredients,
                                         List<String> codes) {
        return new LabelExtraction(true, "Test", new NutritionFacts(400.0, 10.0, satFat, 60.0, sugar, 2.0, 5.0, salt),
                ingredients, codes, new FieldConfidence(1, 1, 1, 1, 1));
    }

    @Test
    void passesWhenWellUnderEveryLimit() {
        Verdict v = engine.evaluate(RuleProfile.defaults(), label(2.0, 0.2, 1.0, List.of("oats"), List.of()), List.of());
        assertThat(v.status()).isEqualTo(Status.PASS);
        assertThat(v.triggeredRules()).isEmpty();
    }

    @Test
    void failsWhenSugarExceedsLimit() {
        Verdict v = engine.evaluate(RuleProfile.defaults(), label(22.0, 0.2, 1.0, List.of(), List.of()), List.of());
        assertThat(v.status()).isEqualTo(Status.FAIL);
        assertThat(v.triggeredRules()).extracting(TriggeredRule::ruleId).containsExactly("MAX_SUGAR");
    }

    @Test
    void warnsWhenCloseToLimitOrUndeclared() {
        Verdict close = engine.evaluate(RuleProfile.defaults(), label(9.0, 0.2, 1.0, List.of(), List.of()), List.of());
        Verdict missing = engine.evaluate(RuleProfile.defaults(), label(null, 0.2, 1.0, List.of(), List.of()), List.of());
        assertThat(close.status()).isEqualTo(Status.WARN);
        assertThat(missing.status()).isEqualTo(Status.WARN);
        assertThat(missing.triggeredRules().getFirst().actual()).isEqualTo("n/a");
    }

    @Test
    void excludedIngredientUsesWholeWordMatch() {
        RuleProfile rules = new RuleProfile(1, 10, 1.5, 5, List.of("egg"), List.of());
        assertThat(engine.evaluate(rules, label(1.0, 0.1, 1.0, List.of("eggplant"), List.of()), List.of()).status())
                .isEqualTo(Status.PASS);
        assertThat(engine.evaluate(rules, label(1.0, 0.1, 1.0, List.of("whole egg powder"), List.of()), List.of()).status())
                .isEqualTo(Status.FAIL);
    }

    @Test
    void dietaryTagCatchesAnimalIngredients() {
        RuleProfile vegan = new RuleProfile(1, 10, 1.5, 5, List.of(), List.of("VEGAN"));
        Verdict v = engine.evaluate(vegan, label(1.0, 0.1, 1.0, List.of("sugar", "skimmed milk powder"), List.of()), List.of());
        assertThat(v.status()).isEqualTo(Status.FAIL);
        assertThat(v.triggeredRules().getFirst().ruleId()).isEqualTo("DIETARY_VEGAN");
    }

    @Test
    void highRiskAdditiveWarns() {
        AdditiveInfo nitrite = new AdditiveInfo("E250", "Sodium Nitrite", "HIGH", "s", "c");
        Verdict v = engine.evaluate(RuleProfile.defaults(), label(1.0, 0.1, 1.0, List.of(), List.of("E250")), List.of(nitrite));
        assertThat(v.status()).isEqualTo(Status.WARN);
    }
}
