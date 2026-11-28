# Development Activity 5 - Updated WSES Assessment

## Assessment scope

This assessment ranks the actual StaffHub components for the purposes of security and service dependency review. Values are descriptive ranking evidence based on implementation and testing, not fabricated sensor or performance measurements.

| Component | Main weakness considered | Implemented control | Rank |
|---|---|---|---|
| Authentication API | Invalid or tampered credentials | bcrypt verification, JWT signature/issuer/audience checks, HttpOnly and SameSite cookie | 1 - highest priority |
| Authorization middleware | Unauthenticated or cross-role access | Server-side `requireAuth` and `requireRole`, protected page routes | 2 |
| Employee creation module | Invalid input or unauthorized record insertion | Field validation, duplicate checks, parameterized insert and role guard | 3 |
| Leave-request module | Cross-user record access or cancellation | Session-derived user ID and owner-scoped queries | 4 |
| Employee directory | Unauthorized or overly broad record access | Authenticated API and work-detail data only | 5 |
| SQLite database | Injection and constraint violations | Foreign keys, constraints, unique indexes and prepared statements | 6 |

## Calculations

Ranking priority is ordered by the impact of a compromise and the existing evidence available:

1. Authentication and authorization were ranked first because they gate every protected operation.
2. Employee creation was ranked above directory reads because it changes database state.
3. Leave ownership was ranked next because it handles per-user records.
4. Data storage and directory reads were ranked below write and identity controls.

## Validation

The final automated suite verifies 401 anonymous access, 403 role restrictions, 401 modified JWT rejection, owner-scoped leave data and controlled input rejection. This updated assessment reflects the implemented application rather than the prototype-only interface.
