# Plan diagrams: LAB-7

## Flow

```mermaid
flowchart TD
    A([Lab manager opens credits page]) --> B[Create credits-type.ts types]
    B --> C[Create credits-query.ts validation]
    C --> D[Create credits-service.ts totals and running balance]
    D --> E["Route handler: create frontend/src/app/api/groups/[groupId]/credits/route.ts, requireRole, FORBIDDEN_GROUP"]
    E --> F[Create credits page and components credits index]
    F --> G["Navigation: modify frontend/src/utils/routes.ts and header.tsx, add CREDITS"]
    G --> H[Write unit, API and e2e tests]
    H --> I{Tests pass for AC-035 to AC-038?}
    I -->|yes| J([Plan complete])
    I -->|no| D
```

## Sequence

```mermaid
sequenceDiagram
    autonumber
    actor U as Lab manager
    participant P as frontend/src/components/credits/index.tsx
    participant API as GET /api/groups/[groupId]/credits
    participant DB as credit_ledger table
    U->>P: picks group G-CHEM and period 2026-03
    P->>+API: request credits (groupId, period)
    API->>DB: select ledger rows (type, amount, booking_id, created_at)
    DB-->>API: five March rows
    API-->>-P: allocated, used, balance, entries newest first
    P-->>U: balance card 150 of 250 and ledger table
```

## Component

```mermaid
flowchart TD
    subgraph UI["UI layer"]
        PAGE["frontend/src/app/(private)/credits/page.tsx"]
        COMP["frontend/src/components/credits/index.tsx"]
        RTS["frontend/src/utils/routes.ts"]
        HDR["frontend/src/components/hoc/header.tsx"]
    end
    subgraph API["API layer"]
        ROUTE["GET /api/groups/[groupId]/credits (frontend/src/app/api/groups/[groupId]/credits/route.ts)"]
    end
    subgraph Service["Service layer"]
        SVC["frontend/src/utils/credits-service.ts"]
        QRY["frontend/src/utils/credits-query.ts"]
        TYP["frontend/src/types/credits-type.ts"]
        SVCL["frontend/src/utils/supabase/service.ts"]
        ENV["frontend/src/utils/api-envelope.ts"]
        CLK["frontend/src/utils/clock.ts"]
    end
    subgraph DB["Database"]
        LEDGER[("credit_ledger table")]
        GROUPS[("lab_groups table")]
    end
    subgraph Tests["Test coverage"]
        UT["frontend/tests/unit/credits-service.test.ts"]
        AT["frontend/tests/api/credits.api.test.ts"]
        ET["frontend/playwright_tests/e2e/credits.spec.ts"]
    end
    PAGE --> COMP
    COMP --> ROUTE
    PAGE --> SVC
    ROUTE --> SVC
    ROUTE --> QRY
    HDR --> RTS
    PAGE --> HDR
    ROUTE --> ENV
    ROUTE --> CLK
    SVC --> TYP
    SVC --> SVCL
    SVCL --> LEDGER
    SVCL --> GROUPS
    SVC --> LEDGER
    SVC --> GROUPS
    UT -.->|covers| SVC
    AT -.->|covers| ROUTE
    ET -.->|covers| COMP
    style RTS fill:#fef3c7,stroke:#d97706,color:#78350f
    style HDR fill:#fef3c7,stroke:#d97706,color:#78350f
    style TYP fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    style SVCL fill:#fef3c7,stroke:#d97706,color:#78350f
    style ENV fill:#fef3c7,stroke:#d97706,color:#78350f
    style CLK fill:#fef3c7,stroke:#d97706,color:#78350f
    style PAGE fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    style COMP fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    style ROUTE fill:#ede9fe,stroke:#7c3aed,color:#3b0764
    style SVC fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    style QRY fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    style LEDGER fill:#f3e8ff,stroke:#9333ea,color:#581c87
    style GROUPS fill:#f3e8ff,stroke:#9333ea,color:#581c87
    style UT fill:#dcfce7,stroke:#16a34a,color:#14532d
    style AT fill:#dcfce7,stroke:#16a34a,color:#14532d
    style ET fill:#dcfce7,stroke:#16a34a,color:#14532d
```

## User journey

```mermaid
flowchart TD
    Start(["As a lab manager I open the credits page"])
    Step1["Pick group G-CHEM and period 2026-03"]
    Step2["System returns credits via GET /api/groups/[groupId]/credits"]
    Branch{{"Is the group allowed?"}}
    Err["System shows 403 FORBIDDEN_GROUP"]
    Step3["Read balance card and ledger table"]
    AC(["AC verified: AC-035 balance, AC-036 ledger, AC-037 group access, AC-038 credits page"])
    Start --> Step1
    Step1 --> Step2
    Step2 --> Branch
    Branch -- "Yes" --> Step3
    Branch -- "No" --> Err
    Step3 --> AC
    style Start fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    style AC fill:#dcfce7,stroke:#16a34a,color:#14532d
    style Err fill:#fee2e2,stroke:#dc2626,color:#7f1d1d
```
