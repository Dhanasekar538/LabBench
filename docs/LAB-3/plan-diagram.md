# Plan diagrams: LAB-3

## Flow

```mermaid
flowchart TD
    A([Researcher opens equipment availability]) --> B[Clock helper getNow returns X-Test-Now in frontend/src/utils/clock.ts]
    B --> C[Create availability query validation in frontend/src/utils/availability-query.ts]
    C --> D[Create availability types in frontend/src/types/availability-type.ts]
    D --> E[Create bookings migration and seed rows]
    E --> F[Create service client in frontend/src/utils/supabase/service.ts]
    F --> G[Create slot builder in frontend/src/utils/availability-service.ts]
    G --> H[Create availability route handler]
    H --> I[Create availability page and slot grid component]
    I --> J[Write unit, api and e2e tests]
    J --> K{Date inside the booking window?}
    K -->|yes| L([Slots returned for the day])
    K -->|no| M([422 OUTSIDE_BOOKING_WINDOW])
```

## Sequence

```mermaid
sequenceDiagram
    autonumber
    actor U as Researcher
    participant P as frontend/src/components/availability/index.tsx
    participant API as GET /equipment/{equipmentId}/availability
    participant EQ as equipment table
    participant BK as bookings table
    U->>P: Pick equipment and date
    P->>+API: Request availability (date)
    API->>EQ: Read equipment status (equipment_id, status)
    EQ-->>API: Equipment status
    API->>BK: Read Confirmed bookings for the day (start_at, end_at, user_id, group_id)
    BK-->>API: Booking rows
    API-->>-P: 24 slots with state and bookedBy
    P-->>U: Slot grid with accessible names
```

## Component

```mermaid
flowchart TD
    subgraph UI["UI layer"]
        PAGE["frontend/src/app/(private)/equipment/[equipmentId]/availability/page.tsx"]
        GRID["frontend/src/components/availability/index.tsx"]
        EQC["frontend/src/components/equipment/index.tsx"]
    end
    subgraph API["API layer"]
        ROUTE["GET /equipment/{equipmentId}/availability (frontend/src/app/api/equipment/[equipmentId]/availability/route.ts)"]
    end
    subgraph Service["Service layer"]
        SVC["frontend/src/utils/availability-service.ts"]
        QRY["frontend/src/utils/availability-query.ts"]
        CLK["frontend/src/utils/clock.ts"]
        SCL["frontend/src/utils/supabase/service.ts"]
        TYP["frontend/src/types/availability-type.ts"]
    end
    subgraph DB["Database"]
        EQ[("equipment table")]
        BK[("bookings table")]
        MIG["supabase/migrations/20261220000100_us003_bookings.sql"]
    end
    subgraph Tests["Test coverage"]
        UT["frontend/tests/unit/availability-service.test.ts"]
        QT["frontend/tests/unit/availability-query.test.ts"]
        AT["frontend/tests/api/availability.api.test.ts"]
        ET["frontend/playwright_tests/e2e/LAB-3.spec.ts"]
    end
    EQC --> PAGE
    PAGE --> GRID
    GRID --> ROUTE
    ROUTE --> SVC
    ROUTE --> QRY
    ROUTE --> CLK
    SVC --> SCL
    SVC --> TYP
    MIG --> BK
    SCL --> EQ
    SCL --> BK
    UT -.->|covers| SVC
    QT -.->|covers| QRY
    AT -.->|covers| ROUTE
    ET -.->|covers| GRID
    style PAGE fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    style GRID fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    style ROUTE fill:#ede9fe,stroke:#7c3aed,color:#3b0764
    style SVC fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    style QRY fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    style CLK fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    style SCL fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    style EQ fill:#f3e8ff,stroke:#9333ea,color:#581c87
    style BK fill:#f3e8ff,stroke:#9333ea,color:#581c87
    style EQC fill:#fef3c7,stroke:#d97706,color:#78350f
    style TYP fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    style MIG fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    style QT fill:#dcfce7,stroke:#16a34a,color:#14532d
    style UT fill:#dcfce7,stroke:#16a34a,color:#14532d
    style AT fill:#dcfce7,stroke:#16a34a,color:#14532d
    style ET fill:#dcfce7,stroke:#16a34a,color:#14532d
```

## User journey

```mermaid
flowchart TD
    Start(["Researcher wants a day view of 30-minute slots"])
    S1["Opens an equipment item and picks a date"]
    S2["System returns slots via GET /equipment/{equipmentId}/availability"]
    D1{{"Date inside the booking window?"}}
    Err["System returns 422 OUTSIDE_BOOKING_WINDOW"]
    D2{{"Equipment Out of Service?"}}
    Ban["System shows red banner, no slot selectable"]
    Grid["Researcher sees free, booked and past slots with group codes and You"]
    AC(["AC verified: AC-009 booked slots, AC-010 group codes, AC-011 Out of Service banner, AC-012 booking window"])
    Start --> S1
    S1 --> S2
    S2 --> D1
    D1 -- "No" --> Err
    D1 -- "Yes" --> D2
    D2 -- "Yes" --> Ban
    D2 -- "No" --> Grid
    Err --> AC
    Ban --> AC
    Grid --> AC
    style Start fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    style AC fill:#dcfce7,stroke:#16a34a,color:#14532d
    style Err fill:#fee2e2,stroke:#dc2626,color:#7f1d1d
    style Ban fill:#fee2e2,stroke:#dc2626,color:#7f1d1d
```
