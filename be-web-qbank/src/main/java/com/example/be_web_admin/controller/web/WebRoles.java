package com.example.be_web_admin.controller.web;

/**
 * Method-level role expressions. They do not enforce lecturer subject scope.
 * SecurityConfig currently applies an additional ADMIN-only temporary barrier to
 * question, AI, catalog and dashboard routes; do not remove it until every path
 * is scoped to live assignments and the full integration tests pass.
 */
public final class WebRoles {
    public static final String STAFF = "hasAnyRole('ADMIN', 'LECTURER')";
    public static final String ADMIN = "hasRole('ADMIN')";

    private WebRoles() {
    }
}
