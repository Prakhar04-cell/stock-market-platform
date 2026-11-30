package com.bullrun.security.security;

import com.bullrun.security.exception.InvalidTokenException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

@DisplayName("JwtTokenValidator Security & Edge Case Tests")
class JwtTokenValidatorTest {

    private JwtTokenValidator validator;
    private static final String TEST_SECRET = "test_only_hmac_sha256_signing_key_minimum_256_bits_for_unit_tests";

    @BeforeEach
    void setUp() {
        validator = new JwtTokenValidator(TEST_SECRET);
    }

    @Test
    void testValidTokenValidation() {
        String token = validator.generateToken("user-123", "trader@bullrun.in", "TRADER", 60_000);
        UserPrincipal principal = validator.validateToken(token);

        assertNotNull(principal);
        assertEquals("user-123", principal.getId());
        assertEquals("trader@bullrun.in", principal.getUsername());
        assertEquals("TRADER", principal.getRole());
        assertFalse(principal.isAdmin());
        assertTrue(principal.getAuthorities().stream().anyMatch(a -> a.getAuthority().equals("ROLE_TRADER")));
    }

    @Test
    void testAdminTokenValidation() {
        String token = validator.generateToken("admin-456", "admin@bullrun.in", "ADMIN", 60_000);
        UserPrincipal principal = validator.validateToken(token);

        assertNotNull(principal);
        assertEquals("admin-456", principal.getId());
        assertEquals("ADMIN", principal.getRole());
        assertTrue(principal.isAdmin());
        assertTrue(principal.getAuthorities().stream().anyMatch(a -> a.getAuthority().equals("ROLE_ADMIN")));
    }

    @Test
    void testExpiredTokenThrowsException() {
        String expiredToken = validator.generateToken("user-123", "trader@bullrun.in", "TRADER", -10_000);

        InvalidTokenException ex = assertThrows(InvalidTokenException.class, () -> {
            validator.validateToken(expiredToken);
        });
        assertTrue(ex.getMessage().contains("expired"));
    }

    @Test
    void testTamperedTokenThrowsException() {
        String token = validator.generateToken("user-123", "trader@bullrun.in", "TRADER", 60_000);
        String tampered = token.substring(0, token.length() - 5) + "abcde";

        assertThrows(InvalidTokenException.class, () -> validator.validateToken(tampered));
    }

    @Test
    void testMissingTokenThrowsException() {
        assertThrows(InvalidTokenException.class, () -> validator.validateToken(null));
        assertThrows(InvalidTokenException.class, () -> validator.validateToken("   "));
    }

    @Test
    @DisplayName("Constructor rejects blank or weak (< 32 byte) JWT secrets fail-fast")
    void testShortOrBlankSecretRejected() {
        assertThrows(IllegalArgumentException.class, () -> new JwtTokenValidator(null));
        assertThrows(IllegalArgumentException.class, () -> new JwtTokenValidator("   "));
        assertThrows(IllegalArgumentException.class, () -> new JwtTokenValidator("too-short-secret"));
    }

    @Test
    @DisplayName("Refresh token type and missing subject claims are rejected")
    void testRefreshTokenAndMissingSubjectRejected() {
        String refreshToken = validator.generateTokenWithType("user-123", "trader@bullrun.in", "TRADER", "refresh", 60_000);
        InvalidTokenException typeEx = assertThrows(InvalidTokenException.class, () -> validator.validateToken(refreshToken));
        assertTrue(typeEx.getMessage().contains("access tokens"));

        String missingSubToken = validator.generateTokenWithType("", "trader@bullrun.in", "TRADER", "access", 60_000);
        assertThrows(InvalidTokenException.class, () -> validator.validateToken(missingSubToken));
    }
}
