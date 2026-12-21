# Plan diagrams: LAB-5 Book equipment

## Flow

```mermaid
flowchart TD
    A([Researcher opens the availability grid to book equipment]) --> B[Write the migration with the four tables, RLS and grants]
    B --> C[Apply the RLS and grants as signed off by THARUN]
    C --> D[Create the RPC create_booking in one transaction]
    D --> E[Create booking types and the booking-rules validators]
    E --> F[Reuse quote-pricing as the single pricing function]
    F --> G[Create the booking-query schema and request hash]
    G --> H[Create the booking-service and map RPC errors]
    H --> I[Modify POST /api/bookings with the Researcher role guard]
    I --> J[Remove the missing credit_ledger fallback from the quote-service]
    J --> K[Build the booking panel and My bookings UI]
    K --> L[Tests titles carry the TC and AC ids, fixed clock, own-row test data]
    L --> M{Do all acceptance criteria pass?}
    M -->|yes| N([Booking story ready for review])
    M -->|no| O[Fix and rerun the tests]
    O --> L
```

## Sequence

```mermaid
sequenceDiagram
    autonumber
    actor R as Researcher
    participant P as frontend/src/components/booking/index.tsx
    participant API as POST /api/bookings
    participant RPC as create_booking RPC
    participant BK as bookings table
    participant CL as credit_ledger table
    participant AL as activity_log table
    R->>P: pick 10:00-11:00 and press Book
    P->>+API: POST /api/bookings with Idempotency-Key
    API->>+RPC: create_booking with credits from quote-pricing
    RPC->>CL: lock the group, read balance for the start month
    CL-->>RPC: balance
    RPC->>BK: insert booking guarded by the exclusion constraint
    BK-->>RPC: booking row
    RPC->>CL: insert Debit row
    CL-->>RPC: ledger row
    RPC->>AL: insert booking.create event
    AL-->>RPC: activity row
    RPC-->>-API: booking
    API-->>-P: 201 booking envelope with requestId
    P-->>R: toast Booking confirmed and listed in My bookings
```

## Component

```mermaid
flowchart TD
    subgraph UI["UI layer"]
        GRID["frontend/src/components/availability/index.tsx"]
        PANEL["frontend/src/components/booking/index.tsx"]
        LIST["frontend/src/components/bookings/index.tsx"]
        PAGE["frontend/src/app/(private)/bookings/page.tsx"]
        HDR["frontend/src/components/hoc/header.tsx"]
        ROUTES["frontend/src/utils/routes.ts"]
        TYPES["frontend/src/types/booking-type.ts"]
    end
    subgraph API["API layer"]
        ROUTE["POST /api/bookings (frontend/src/app/api/bookings/route.ts)"]
    end
    subgraph Service["Service layer"]
        BSVC["frontend/src/utils/booking-service.ts"]
        RULES["frontend/src/utils/booking-rules.ts"]
        QUERY["frontend/src/utils/booking-query.ts"]
        PRICE["frontend/src/utils/quote-pricing.ts"]
        QSVC["frontend/src/utils/quote-service.ts"]
        CLOCK["frontend/src/utils/clock.ts"]
        ENV["frontend/src/utils/api-envelope.ts"]
        SVC["frontend/src/utils/supabase/service.ts"]
    end
    subgraph DB["Database"]
        BK[("bookings table")]
        CL[("credit_ledger table")]
        AL[("activity_log table")]
        CERT[("certifications table")]
        GRP[("lab_groups table")]
    end
    subgraph Tests["Test coverage"]
        UT["frontend/tests/unit/booking-rules.test.ts"]
        AT["frontend/tests/api/booking.api.test.ts"]
        ET["frontend/playwright_tests/e2e/LAB-5.spec.ts"]
        QUT["frontend/tests/unit/quote-service.test.ts"]
        QAT["frontend/tests/api/quote.api.test.ts"]
    end
    GRID --> PANEL
    HDR --> ROUTES
    PANEL --> TYPES
    ROUTE --> ENV
    RULES --> CLOCK
    BSVC --> SVC
    QUT -.->|covers| QSVC
    QAT -.->|covers| QSVC
    PAGE --> LIST
    PANEL --> ROUTE
    LIST --> ROUTE
    ROUTE --> BSVC
    ROUTE --> QUERY
    BSVC --> RULES
    BSVC --> PRICE
    QSVC --> PRICE
    BSVC --> BK
    BSVC --> CL
    BSVC --> AL
    BSVC --> CERT
    QSVC --> CL
    QSVC --> GRP
    UT -.->|covers| RULES
    AT -.->|covers| ROUTE
    ET -.->|covers| PANEL
    style HDR fill:#fef3c7,stroke:#d97706,color:#78350f
    style ROUTES fill:#fef3c7,stroke:#d97706,color:#78350f
    style TYPES fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    style CLOCK fill:#fef3c7,stroke:#d97706,color:#78350f
    style ENV fill:#fef3c7,stroke:#d97706,color:#78350f
    style SVC fill:#fef3c7,stroke:#d97706,color:#78350f
    style QUT fill:#dcfce7,stroke:#16a34a,color:#14532d
    style QAT fill:#dcfce7,stroke:#16a34a,color:#14532d
    style GRID fill:#fef3c7,stroke:#d97706,color:#78350f
    style PANEL fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    style LIST fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    style PAGE fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    style ROUTE fill:#ede9fe,stroke:#7c3aed,color:#3b0764
    style BSVC fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    style RULES fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    style QUERY fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    style PRICE fill:#fef3c7,stroke:#d97706,color:#78350f
    style QSVC fill:#fef3c7,stroke:#d97706,color:#78350f
    style BK fill:#f3e8ff,stroke:#9333ea,color:#581c87
    style CL fill:#f3e8ff,stroke:#9333ea,color:#581c87
    style AL fill:#f3e8ff,stroke:#9333ea,color:#581c87
    style CERT fill:#f3e8ff,stroke:#9333ea,color:#581c87
    style GRP fill:#f3e8ff,stroke:#9333ea,color:#581c87
    style UT fill:#dcfce7,stroke:#16a34a,color:#14532d
    style AT fill:#dcfce7,stroke:#16a34a,color:#14532d
    style ET fill:#dcfce7,stroke:#16a34a,color:#14532d
```

## User journey

```mermaid
flowchart TD
    Start(["Researcher wants to book an instrument for a time range"])
    S1["Pick free slots 10:00-11:00 on the availability grid"]
    S2["Booking panel shows the live quote and Balance after"]
    D1{{"Would the balance go negative?"}}
    Dis["Book is disabled"]
    S3["Press Book, POST /api/bookings creates the booking"]
    S4["Toast Booking confirmed and booking listed in My bookings"]
    AC(["AC verified for booking: AC-017, AC-018, AC-019, AC-020, AC-021, AC-022, AC-023, AC-024, AC-025, AC-026, AC-027"])
    Start --> S1
    S1 --> S2
    S2 --> D1
    D1 -- "Yes" --> Dis
    D1 -- "No" --> S3
    Dis --> AC
    S3 --> S4
    S4 --> AC
    style Start fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    style Dis fill:#fee2e2,stroke:#dc2626,color:#7f1d1d
    style AC fill:#dcfce7,stroke:#16a34a,color:#14532d
```
