package com.labellens.profile;

import com.labellens.cache.CacheStore;
import com.labellens.domain.RuleProfile;
import com.labellens.runtime.Callers;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Size;
import java.time.Duration;
import java.util.List;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/profile/rules")
public class ProfileController {

    public record RulesRequest(
            @DecimalMin("0") @DecimalMax("100") double maxSugarPer100g,
            @DecimalMin("0") @DecimalMax("100") double maxSaltPer100g,
            @DecimalMin("0") @DecimalMax("100") double maxSatFatPer100g,
            @Size(max = 50) List<@Size(max = 60) String> excludedIngredients,
            @Size(max = 10) List<@Size(max = 30) String> dietaryTags) {}

    private final ProfileRepository repo;
    private final CacheStore cache;

    public ProfileController(ProfileRepository repo, CacheStore cache) {
        this.repo = repo;
        this.cache = cache;
    }

    @GetMapping
    public ResponseEntity<RuleProfile> get(Authentication auth) {
        var caller = Callers.from(auth);
        RuleProfile p = repo.find(caller.userId()).orElse(RuleProfile.defaults());
        return ResponseEntity.ok().eTag("\"rv-" + p.ruleVersion() + "\"").body(p);
    }

    @PutMapping
    public ResponseEntity<RuleProfile> put(@Valid @RequestBody RulesRequest body, Authentication auth) {
        var caller = Callers.from(auth);
        RuleProfile saved = repo.save(caller.userId(), new RuleProfile(0, body.maxSugarPer100g(),
                body.maxSaltPer100g(), body.maxSatFatPer100g(), body.excludedIngredients(), body.dietaryTags()));
        cache.set("user:" + caller.userId() + ":rule_version", Integer.toString(saved.ruleVersion()), Duration.ofDays(30));
        return ResponseEntity.ok().eTag("\"rv-" + saved.ruleVersion() + "\"").body(saved);
    }
}
