package com.bullrun.security.security;

import com.bullrun.security.exception.InvalidTokenException;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.ExpiredJwtException;
import io.jsonwebtoken.JwtException;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.util.Date;

/**
 * Validates HMAC-SHA256 JWT access tokens issued by BullRun authentication services
 * and extracts typed {@link UserPrincipal} security context metadata.
 */
@Component
public class JwtTokenValidator {

    private static final int MIN_SECRET_BYTES = 32;

    private final SecretKey signingKey;

    public JwtTokenValidator(@Value("${bullrun.security.jwt.secret}") String secret) {
        if (secret == null || secret.isBlank()) {
            throw new IllegalArgumentException(
                "JWT secret must be provided via configuration (bullrun.security.jwt.secret / JWT_SECRET)"
            );
        }
        byte[] keyBytes = secret.getBytes(StandardCharsets.UTF_8);
        if (keyBytes.length < MIN_SECRET_BYTES) {
            throw new IllegalArgumentException(
                "JWT secret must be at least 32 UTF-8 bytes (256 bits) for HS256 signing security"
            );
        }
        this.signingKey = Keys.hmacShaKeyFor(keyBytes);
    }

    /**
     * Validates a JWT access token and extracts the authenticated {@link UserPrincipal}.
     *
     * @param token Raw JWT string without the Bearer prefix
     * @return Authenticated principal extracted from verified claims
     * @throws InvalidTokenException if missing, malformed, expired, unsigned, or wrong token type
     */
    public UserPrincipal validateToken(String token) {
        if (token == null || token.trim().isEmpty()) {
            throw new InvalidTokenException("JWT token is missing");
        }

        try {
            Claims claims = Jwts.parser()
                .verifyWith(this.signingKey)
                .build()
                .parseSignedClaims(token.trim())
                .getPayload();

            Date expiration = claims.getExpiration();
            if (expiration != null && expiration.before(new Date())) {
                throw new InvalidTokenException("JWT token has expired");
            }

            String tokenType = claims.get("type", String.class);
            if (tokenType != null && !"access".equalsIgnoreCase(tokenType)) {
                throw new InvalidTokenException("Invalid token type. Only access tokens are accepted.");
            }

            String userId = claims.getSubject();
            if (userId == null || userId.trim().isEmpty()) {
                throw new InvalidTokenException("JWT subject claim is missing");
            }

            String role = claims.get("role", String.class);
            if (role == null || role.trim().isEmpty()) {
                role = "TRADER";
            }

            String email = claims.get("email", String.class);
            if (email == null || email.trim().isEmpty()) {
                email = userId;
            }

            return new UserPrincipal(userId, email, role);

        } catch (ExpiredJwtException e) {
            throw new InvalidTokenException("JWT token has expired", e);
        } catch (JwtException | IllegalArgumentException e) {
            throw new InvalidTokenException("Invalid JWT token", e);
        }
    }

    /**
     * Generates a signed access token for automated unit and integration tests.
     */
    public String generateToken(String userId, String email, String role, long expirationMillis) {
        return generateTokenWithType(userId, email, role, "access", expirationMillis);
    }

    /**
     * Generates a signed JWT token with an explicit {@code type} claim for token-type testing.
     */
    public String generateTokenWithType(
        String userId,
        String email,
        String role,
        String type,
        long expirationMillis
    ) {
        Date now = new Date();
        Date expiryDate = new Date(now.getTime() + expirationMillis);

        return Jwts.builder()
            .subject(userId)
            .claim("role", role)
            .claim("email", email)
            .claim("type", type)
            .issuedAt(now)
            .expiration(expiryDate)
            .signWith(this.signingKey)
            .compact();
    }
}
