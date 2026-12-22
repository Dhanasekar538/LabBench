# LAB-10 plan diagrams

## Flow

```mermaid
flowchart TD
    Start([Researcher reports a fault on equipment]) --> M[Create the migration that replaces report_fault and create_booking]
    M --> L[report_fault keeps the equipment row lock as the first row lock]
    L --> C{Severity Critical?}
    C -->|no| P[Pass the ids through in fault-service as an empty list]
    C -->|yes| F[report_fault flags future Confirmed bookings, adds Refund ledger row and activity event]
    F --> S[create_booking reads the equipment row for share, so a waiting booking sees Out of Service]
    S --> P2[Pass the ids through in fault-service with affectedBookings]
    P --> MAP[Add status mapping NeedsReschedule to Needs Reschedule in booking-query and booking-service]
    P2 --> MAP
    MAP --> UI[Needs Reschedule row shows status text and Rebook link]
    UI --> T([Write the unit, api and e2e tests])
```

## Sequence

```mermaid
sequenceDiagram
    autonumber
    actor U as Researcher
    participant F as POST /equipment/{equipmentId}/faults
    participant E as equipment table
    participant B as bookings table
    participant L as credit_ledger table
    participant A as activity_log table
    participant P as frontend/src/components/bookings/index.tsx
    participant G as GET /bookings
    U->>+F: Report a Critical fault
    F->>E: Lock the equipment row and set Out of Service
    E-->>F: Status Out of Service
    F->>B: Flag future Confirmed bookings NeedsReschedule
    B-->>F: Flagged booking ids
    F->>L: Insert one Refund per booking
    L-->>F: Saved
    F->>A: Insert one activity event per booking
    A-->>F: Saved
    F-->>-U: ticket, equipmentStatus, affectedBookings
    U->>P: Open My bookings
    P->>+G: Request own bookings
    G->>B: Read own bookings
    B-->>G: Rows with status
    G-->>-P: Status Needs Reschedule
    P-->>U: Needs reschedule text and Rebook link
```

## Component

```mermaid
flowchart TD
    subgraph UI["UI layer"]
        PAGE["frontend/src/components/bookings/index.tsx"]
    end
    subgraph API["API layer"]
        FAULTS["POST /equipment/{equipmentId}/faults"]
        LIST["GET /bookings"]
        CREATE["POST /bookings"]
    end
    subgraph Service["Service layer"]
        FS["frontend/src/utils/fault-service.ts"]
        BS["frontend/src/utils/booking-service.ts"]
        BQ["frontend/src/utils/booking-query.ts"]
    end
    subgraph DB["Database"]
        RF["report_fault function (us010_out_of_service migration)"]
        CB["create_booking function (us010_out_of_service migration)"]
        EQ[("equipment table")]
        BK[("bookings table")]
        CL[("credit_ledger table")]
        AL[("activity_log table")]
    end
    subgraph Tests["Test coverage"]
        TU["frontend/tests/unit/out-of-service.test.ts"]
        TA["frontend/tests/api/out-of-service.api.test.ts"]
        TE["frontend/playwright_tests/e2e/LAB-10.spec.ts"]
    end
    PAGE --> LIST
    FAULTS --> FS
    LIST --> BS
    CREATE --> BS
    BS --> BQ
    FS --> RF
    BS --> CB
    BS --> BK
    RF --> EQ
    RF --> BK
    RF --> CL
    RF --> AL
    CB --> EQ
    CB --> BK
    CB --> CL
    CB --> AL
    TU -.->|covers| BQ
    TU -.->|covers| FS
    TA -.->|covers| RF
    TA -.->|covers| CB
    TE -.->|covers| PAGE
    style PAGE fill:#fef3c7,stroke:#d97706,color:#78350f
    style FS fill:#fef3c7,stroke:#d97706,color:#78350f
    style BS fill:#fef3c7,stroke:#d97706,color:#78350f
    style BQ fill:#fef3c7,stroke:#d97706,color:#78350f
    style RF fill:#f3e8ff,stroke:#9333ea,color:#581c87
    style CB fill:#f3e8ff,stroke:#9333ea,color:#581c87
    style TU fill:#dcfce7,stroke:#16a34a,color:#14532d
    style TA fill:#dcfce7,stroke:#16a34a,color:#14532d
    style TE fill:#dcfce7,stroke:#16a34a,color:#14532d
```

## User journey

```mermaid
flowchart TD
    Start(["Researcher has future bookings on equipment"]) --> Fault["A Critical fault is reported on the equipment"]
    Fault --> Branch{"Booking already started?"}
    Branch -->|yes| Keep["Running booking stays Confirmed with no refund"]
    Branch -->|no| Flag["Future booking is flagged Needs Reschedule and refunded"]
    Flag --> Open["Researcher opens My bookings and sees the out of service text"]
    Open --> Rebook["Researcher follows the Rebook link to the availability page"]
    Rebook --> Resolve["Later the ticket is resolved and flagged bookings stay flagged"]
    Resolve --> AC(["AC verified: AC-046 flag and refund once, AC-047 running booking untouched, AC-048 text and Rebook link"])
    Keep --> AC
    style Start fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    style AC fill:#dcfce7,stroke:#16a34a,color:#14532d
```
