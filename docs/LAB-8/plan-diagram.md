# Plan diagrams: LAB-8 Report an equipment fault

## Flow

```mermaid
flowchart TD
    A([Researcher opens the equipment page]) --> S1["Add us008_report_fault migration: maintenance_tickets table, seeds T-1 T-2 T-3"]
    S1 --> S2["Create function report_fault: lock equipment row, insert ticket, activity_log event, revoke and grant execute"]
    S2 --> S3["Create ticket types and fault-rules parser with the fault policy text"]
    S3 --> S4["Create fault-service: reportFault calls report_fault RPC, returns affectedBookings"]
    S4 --> S5["Replace 501 stub route: role guard, parse body, clock, service, envelope"]
    S5 --> S6["Create report-fault-dialog: severity, description field, policy text, errors, focus"]
    S6 --> S7["Modify equipment cards and page: Report fault button, disabled for Auditor"]
    S7 --> S8["Unit and API tests: fault-rules, report-fault, faults, role-guard, equipment"]
    S8 --> S9["Browser tests: LAB-8 spec and LAB-2 counts, screenshots evidence"]
    S9 --> V{Severity and description valid?}
    V -->|no| E([400 VALIDATION_ERROR with field messages])
    V -->|yes| C{Critical fault on Available equipment?}
    C -->|yes| O([201 ticket Reported and equipment Out of Service])
    C -->|no| M([201 ticket Reported and status unchanged])
```

## Sequence

```mermaid
sequenceDiagram
    autonumber
    actor U as Researcher
    participant D as report-fault-dialog.tsx
    participant API as POST /api/equipment/{equipmentId}/faults
    participant S as fault-service.ts
    participant DB as maintenance_tickets table
    participant EQ as equipment table
    participant LOG as activity_log table
    U->>D: Choose severity and describe the fault
    D->>+API: severity, description
    API->>+S: reportFault with reporter, clock time, request id
    S->>DB: report_fault insert Reported ticket
    DB-->>S: ticket
    S->>EQ: report_fault set Out of Service when Critical
    EQ-->>S: equipment status
    S->>LOG: report_fault write fault.report event
    LOG-->>S: saved
    S-->>-API: ticket, equipmentStatus, affectedBookings empty
    API-->>-D: 201 envelope
    D-->>U: Fault reported message and refreshed equipment list
```

## Component

```mermaid
flowchart TD
    subgraph UI["UI layer"]
        PAGE["frontend/src/app/(private)/equipment/page.tsx"]
        LIST["frontend/src/components/equipment/index.tsx"]
        DIALOG["frontend/src/components/equipment/report-fault-dialog.tsx"]
    end
    subgraph API["API layer"]
        ROUTE["POST /api/equipment/{equipmentId}/faults frontend/src/app/api/equipment/[equipmentId]/faults/route.ts"]
    end
    subgraph Service["Service layer"]
        GUARD["frontend/src/utils/require-role.ts"]
        ENV["frontend/src/utils/api-envelope.ts"]
        CLOCK["frontend/src/utils/clock.ts"]
        RULES["frontend/src/utils/fault-rules.ts"]
        SVC["frontend/src/utils/fault-service.ts"]
        CLIENT["frontend/src/utils/supabase/service.ts"]
        TYPES["frontend/src/types/ticket-type.ts"]
    end
    subgraph DB["Database"]
        MIG["us008_report_fault migration in supabase/migrations/"]
        TICKETS[("maintenance_tickets table")]
        EQUIP[("equipment table")]
        LOG[("activity_log table")]
    end
    subgraph Tests["Test coverage"]
        TRULES["frontend/tests/unit/fault-rules.test.ts"]
        TDIALOG["frontend/tests/unit/report-fault.test.ts"]
        TAPI["frontend/tests/api/faults.api.test.ts"]
        TGUARD["frontend/tests/api/role-guard.api.test.ts"]
        TEQUIP["frontend/tests/api/equipment.api.test.ts"]
        E2E["frontend/playwright_tests/e2e/LAB-8.spec.ts"]
        E2E2["frontend/playwright_tests/e2e/LAB-2.spec.ts"]
    end
    PAGE --> LIST
    LIST --> DIALOG
    DIALOG --> ROUTE
    DIALOG --> RULES
    ROUTE --> GUARD
    ROUTE --> ENV
    ROUTE --> CLOCK
    ROUTE --> RULES
    ROUTE --> SVC
    SVC --> CLIENT
    SVC --> TYPES
    SVC --> TICKETS
    SVC --> EQUIP
    SVC --> LOG
    MIG --> TICKETS
    TRULES -.->|covers| RULES
    TDIALOG -.->|covers| DIALOG
    TDIALOG -.->|covers| LIST
    TAPI -.->|covers| ROUTE
    TGUARD -.->|covers| ROUTE
    TEQUIP -.->|covers| EQUIP
    E2E -.->|covers| DIALOG
    E2E2 -.->|covers| LIST
    style PAGE fill:#fef3c7,stroke:#d97706,color:#78350f
    style LIST fill:#fef3c7,stroke:#d97706,color:#78350f
    style DIALOG fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    style ROUTE fill:#ede9fe,stroke:#7c3aed,color:#3b0764
    style RULES fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    style SVC fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    style TYPES fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    style MIG fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    style TICKETS fill:#f3e8ff,stroke:#9333ea,color:#581c87
    style EQUIP fill:#f3e8ff,stroke:#9333ea,color:#581c87
    style LOG fill:#f3e8ff,stroke:#9333ea,color:#581c87
    style TRULES fill:#dcfce7,stroke:#16a34a,color:#14532d
    style TDIALOG fill:#dcfce7,stroke:#16a34a,color:#14532d
    style TAPI fill:#dcfce7,stroke:#16a34a,color:#14532d
    style TGUARD fill:#dcfce7,stroke:#16a34a,color:#14532d
    style TEQUIP fill:#dcfce7,stroke:#16a34a,color:#14532d
    style E2E fill:#dcfce7,stroke:#16a34a,color:#14532d
    style E2E2 fill:#dcfce7,stroke:#16a34a,color:#14532d
```

## User journey

```mermaid
flowchart TD
    Start(["Researcher opens the equipment page"])
    Press["Press Report fault on an equipment card"]
    Fill["Choose severity and describe the fault"]
    Valid{{"Severity and description valid?"}}
    Err["System shows 'Describe the fault in at least 10 characters' next to the field"]
    Crit{{"Critical fault?"}}
    Offline["System creates a Reported ticket and sets equipment Out of Service"]
    Stays["System creates a Reported ticket and equipment stays Available"]
    AC(["AC verified: ticket and field message, AC-039, AC-040, AC-041"])
    Start --> Press
    Press --> Fill
    Fill --> Valid
    Valid -- "No" --> Err
    Err --> Fill
    Valid -- "Yes" --> Crit
    Crit -- "Yes" --> Offline
    Crit -- "No" --> Stays
    Offline --> AC
    Stays --> AC
    style Start fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    style AC fill:#dcfce7,stroke:#16a34a,color:#14532d
    style Err fill:#fee2e2,stroke:#dc2626,color:#7f1d1d
```
