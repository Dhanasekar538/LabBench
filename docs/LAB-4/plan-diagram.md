# Plan diagrams: LAB-4

## Flow

```mermaid
flowchart TD
    A([Researcher requests price quote]) --> B[Create quote types in frontend/src/types/quote-type.ts]
    B --> C[Create quote-pricing.ts: pure functions, validate BR-001 shape, enumerate slots, peak multiplier, round up]
    C --> D[Create body schema in frontend/src/utils/quote-query.ts]
    D --> E[Create balance service in frontend/src/utils/quote-service.ts]
    E --> F[Create quote route in frontend/src/app/api/bookings/quote/route.ts]
    F --> G[Create tests: titles carry TC and AC tags, unit quote-pricing and api quote]
    G --> H{Tests pass for AC-013 to AC-016?}
    H -->|yes| I([Quote ready for review])
    H -->|no| C
```

## Sequence

```mermaid
sequenceDiagram
    autonumber
    actor R as Researcher
    participant API as POST /bookings/quote
    participant EQ as equipment table
    participant PR as profiles table
    participant CL as credit_ledger table
    R->>+API: quote request (equipmentId, start, end)
    API->>EQ: select credits_per_slot
    EQ-->>API: credits per slot
    API->>PR: select group_id
    PR-->>API: group id
    API->>CL: select amount for group and period
    CL-->>API: ledger amounts
    API-->>-R: credits, breakdown, balance, balanceAfter
```

## Component

```mermaid
flowchart TD
    subgraph API["API layer"]
        ROUTE["POST /bookings/quote (frontend/src/app/api/bookings/quote/route.ts)"]
    end
    subgraph Service["Service layer"]
        QUERY["frontend/src/utils/quote-query.ts"]
        SERVICE["frontend/src/utils/quote-service.ts"]
        PRICING["frontend/src/utils/quote-pricing.ts"]
        TYPES["frontend/src/types/quote-type.ts"]
        ENVELOPE["frontend/src/utils/api-envelope.ts"]
        SVC["frontend/src/utils/supabase/service.ts"]
    end
    subgraph DB["Database"]
        EQ[("equipment table")]
        PR[("profiles table")]
        CL[("credit_ledger table")]
    end
    subgraph Tests["Test coverage"]
        UNIT["frontend/tests/unit/quote-pricing.test.ts"]
        APIT["frontend/tests/api/quote.api.test.ts"]
    end
    ROUTE --> QUERY
    ROUTE --> SERVICE
    SERVICE --> PRICING
    SERVICE --> TYPES
    ROUTE --> ENVELOPE
    SERVICE --> SVC
    SERVICE --> EQ
    SERVICE --> PR
    SERVICE --> CL
    UNIT -.->|covers| PRICING
    APIT -.->|covers| ROUTE
    style ROUTE fill:#ede9fe,stroke:#7c3aed,color:#3b0764
    style QUERY fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    style SERVICE fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    style PRICING fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    style TYPES fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    style ENVELOPE fill:#fef3c7,stroke:#d97706,color:#78350f
    style SVC fill:#fef3c7,stroke:#d97706,color:#78350f
    style EQ fill:#f3e8ff,stroke:#9333ea,color:#581c87
    style PR fill:#f3e8ff,stroke:#9333ea,color:#581c87
    style CL fill:#f3e8ff,stroke:#9333ea,color:#581c87
    style UNIT fill:#dcfce7,stroke:#16a34a,color:#14532d
    style APIT fill:#dcfce7,stroke:#16a34a,color:#14532d
```

## User journey

```mermaid
flowchart TD
    Start(["Researcher wants the credit cost of a time range before booking"])
    Step1["Researcher sends equipmentId, start and end"]
    Step2["System prices slots via POST /bookings/quote"]
    Branch{{"Is the slot shape valid?"}}
    Err["System returns 422 INVALID_SLOT naming the rule"]
    AC(["AC verified: quote credits and breakdown, AC-013, AC-014, AC-015, AC-016"])
    Start --> Step1
    Step1 --> Step2
    Step2 --> Branch
    Branch -- "Yes" --> AC
    Branch -- "No" --> Err
    Err --> Step1
    style Start fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    style AC fill:#dcfce7,stroke:#16a34a,color:#14532d
    style Err fill:#fee2e2,stroke:#dc2626,color:#7f1d1d
```
