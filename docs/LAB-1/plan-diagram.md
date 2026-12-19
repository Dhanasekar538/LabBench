# Plan diagrams: LAB-1

## Flow

```mermaid
flowchart TD
    A([Lab member opens LabBench]) --> B[Scaffold frontend with package set and test configs]
    B --> C[Add route constants and envelope helper]
    C --> D[Add Supabase clients for server browser and proxy]
    D --> E["Database migration, additive with no DROP TRUNCATE or DELETE: profiles with user_id text and auth_user_id uuid, DO-block policy guard, REVOKE ALL then GRANT SELECT, then seed users"]
    E --> F[Add proxy redirect and 401 envelope]
    F --> G[Add requireRole guard]
    G --> H[Add stub handlers for bookings faults and tickets]
    H --> I[Add login page and header and equipment shell]
    I --> J[Tests with titles carrying TC and AC and fixed clock: unit api e2e]
    J --> K{All AC tests pass?}
    K -->|yes| L([Story ready for review])
    K -->|no| H
```

## Sequence

```mermaid
sequenceDiagram
    autonumber
    actor U as Lab member
    participant P as frontend/src/components/login/index.tsx
    participant PX as frontend/src/proxy.ts
    participant API as POST /api/bookings
    participant DB as profiles table
    U->>P: Submit e-mail and password
    P->>PX: Open /equipment with session cookie
    PX-->>P: Page allowed
    P->>+API: POST /api/bookings
    API->>DB: Select role by auth_user_id
    DB-->>API: role
    API-->>-P: 403 FORBIDDEN_ROLE for Auditor, 501 NOT_IMPLEMENTED for an allowed role
    P-->>U: Equipment page with header name and role
```

## Component

```mermaid
flowchart TD
    subgraph UI["UI layer"]
        LOGINPAGE["frontend/src/app/(public)/login/page.tsx"]
        LOGINFORM["frontend/src/components/login/index.tsx"]
        PRIVLAYOUT["frontend/src/app/(private)/layout.tsx"]
        HEADER["frontend/src/components/hoc/header.tsx"]
        EQPAGE["frontend/src/app/(private)/equipment/page.tsx"]
    end
    subgraph API["API layer"]
        PROXY["frontend/src/proxy.ts"]
        BOOKINGS["POST /api/bookings (frontend/src/app/api/bookings/route.ts)"]
        FAULTS["POST /api/equipment/{equipmentId}/faults (frontend/src/app/api/equipment/[equipmentId]/faults/route.ts)"]
        TICKETS["PATCH /api/tickets/{ticketId}/status (frontend/src/app/api/tickets/[ticketId]/status/route.ts)"]
    end
    subgraph Service["Service layer"]
        GUARD["frontend/src/utils/require-role.ts"]
        ENVELOPE["frontend/src/utils/api-envelope.ts"]
        ROUTES["frontend/src/utils/routes.ts"]
        SBSERVER["frontend/src/utils/supabase/server.ts"]
        SBBROWSER["frontend/src/utils/supabase/browser.ts"]
        SBPROXY["frontend/src/utils/supabase/proxy-client.ts"]
        SEED["frontend/scripts/seed-users.ts"]
    end
    subgraph DB["Database"]
        PROFILES[("profiles table")]
        MIGRATION["supabase/migrations/20261219000001_profiles.sql"]
    end
    subgraph Tests["Test coverage"]
        UNITGUARD["frontend/tests/unit/require-role.test.ts"]
        UNITENV["frontend/tests/unit/api-envelope.test.ts"]
        APITEST["frontend/tests/api/role-guard.api.test.ts"]
        E2E["frontend/playwright_tests/e2e/login.spec.ts"]
    end
    LOGINPAGE --> LOGINFORM
    LOGINFORM --> SBBROWSER
    PRIVLAYOUT --> HEADER
    HEADER --> SBSERVER
    EQPAGE --> ROUTES
    PROXY --> SBPROXY
    PROXY --> ENVELOPE
    BOOKINGS --> GUARD
    FAULTS --> GUARD
    TICKETS --> GUARD
    GUARD --> ENVELOPE
    GUARD --> SBSERVER
    SBSERVER --> PROFILES
    SEED --> PROFILES
    MIGRATION --> PROFILES
    UNITGUARD -.->|covers| GUARD
    UNITENV -.->|covers| ENVELOPE
    APITEST -.->|covers| BOOKINGS
    APITEST -.->|covers| FAULTS
    APITEST -.->|covers| TICKETS
    E2E -.->|covers| PROXY
    E2E -.->|covers| LOGINFORM
    style LOGINPAGE fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    style LOGINFORM fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    style PRIVLAYOUT fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    style HEADER fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    style EQPAGE fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    style PROXY fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    style BOOKINGS fill:#ede9fe,stroke:#7c3aed,color:#3b0764
    style FAULTS fill:#ede9fe,stroke:#7c3aed,color:#3b0764
    style TICKETS fill:#ede9fe,stroke:#7c3aed,color:#3b0764
    style GUARD fill:#fee2e2,stroke:#dc2626,color:#7f1d1d
    style ENVELOPE fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    style ROUTES fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    style SBSERVER fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    style SBBROWSER fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    style SBPROXY fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    style SEED fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    style PROFILES fill:#f3e8ff,stroke:#9333ea,color:#581c87
    style MIGRATION fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    style UNITGUARD fill:#dcfce7,stroke:#16a34a,color:#14532d
    style UNITENV fill:#dcfce7,stroke:#16a34a,color:#14532d
    style APITEST fill:#dcfce7,stroke:#16a34a,color:#14532d
    style E2E fill:#dcfce7,stroke:#16a34a,color:#14532d
```

## User journey

```mermaid
flowchart TD
    Start(["As a lab member I open LabBench equipment"])
    Visit["Visitor not signed in opens /equipment"]
    Redirect["System redirects to /login via proxy"]
    Login["Researcher U-01 submits e-mail and password"]
    Land["System lands on /equipment and header shows Rina Shah and Researcher"]
    Role{{"Role allowed by BR-013 matrix?"}}
    Deny["System returns 403 FORBIDDEN_ROLE and writes nothing"]
    Stub["Allowed role gets 501 NOT_IMPLEMENTED and nothing is written"]
    AC(["AC verified: AC-001 redirect, AC-002 header, AC-003 Auditor denied, AC-004 Technician denied, matrix rows 403 vs 501"])
    Start --> Visit
    Visit --> Redirect
    Redirect --> Login
    Login --> Land
    Land --> Role
    Role -- "Yes" --> Deny
    Role -- "No" --> Stub
    Stub --> AC
    Deny --> AC
    style Start fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    style AC fill:#dcfce7,stroke:#16a34a,color:#14532d
    style Deny fill:#fee2e2,stroke:#dc2626,color:#7f1d1d
```
