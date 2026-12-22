# Plan diagrams: LAB-9

## Flow

```mermaid
flowchart TD
    A([Lab Technician works a maintenance ticket]) --> M[Migration creates ticket_events table and advance_ticket function with grants]
    M --> R[Ticket rules: next status and transition check in ticket-rules.ts]
    R --> S[Ticket service lists tickets with history and calls advance_ticket]
    S --> L[List route GET /api/tickets with optional status query]
    L --> P[Advance route PATCH replaces the 501 stub]
    P --> B[Board with columns and Resolved list, history and Advance button]
    B --> N[Navigation: board path and header link for the board roles]
    N --> T[Tests: unit, api, e2e and role-guard update]
    T --> C{Last open Critical ticket Resolved?}
    C -->|yes| E[Equipment returns to Available]
    C -->|no| F[Equipment status is unchanged]
```

## Sequence

```mermaid
sequenceDiagram
    autonumber
    actor U as Lab Technician
    participant B as src/components/tickets/index.tsx
    participant G as GET /api/tickets
    participant P as PATCH /api/tickets/{ticketId}/status
    participant F as advance_ticket function
    participant MT as maintenance_tickets table
    participant TE as ticket_events table
    U->>B: Open the ticket board
    B->>+G: Request tickets with history
    G->>MT: Select tickets
    MT-->>G: Ticket rows
    G->>TE: Select history steps
    TE-->>G: Step rows
    G-->>-B: tickets with history
    B-->>U: Columns and Resolved list
    U->>B: Press Advance on a ticket
    B->>+P: Next status with If-Match version
    P->>+F: Ticket, target status, actor and time
    F->>MT: Update status and version
    MT-->>F: Updated ticket
    F->>TE: Insert step with actor and time
    TE-->>F: Saved step
    F-->>-P: ticket and equipmentStatus
    P-->>-B: 200 ticket and equipmentStatus
    B->>+G: Reload tickets
    G-->>-B: tickets with history
    B-->>U: Card moved and history shows the new step
```

## Component

```mermaid
flowchart TD
    subgraph UI["UI layer"]
        PAGE["src/app/(private)/tickets/page.tsx"]
        BOARD["src/components/tickets/index.tsx"]
        HEADER["src/components/hoc/header.tsx"]
    end
    subgraph API["API layer"]
        GETR["GET /api/tickets"]
        GETF["src/app/api/tickets/route.ts"]
        PATCHR["PATCH /api/tickets/{ticketId}/status"]
        PATCHF["src/app/api/tickets/[ticketId]/status/route.ts"]
    end
    subgraph Service["Service layer"]
        SVC["src/utils/ticket-service.ts"]
        RULES["src/utils/ticket-rules.ts"]
        TYPES["src/types/ticket-type.ts"]
        PATHS["src/utils/routes.ts"]
    end
    subgraph DB["Database"]
        FN["advance_ticket function"]
        MT[("maintenance_tickets table")]
        TE[("ticket_events table")]
        EQ[("equipment table")]
        LOG[("activity_log table")]
    end
    subgraph Tests["Test coverage"]
        UT["tests/unit/ticket-rules.test.ts"]
        AT["tests/api/tickets.api.test.ts"]
        RG["tests/api/role-guard.api.test.ts"]
        E2E["playwright_tests/e2e/LAB-9.spec.ts"]
    end
    PAGE --> BOARD
    BOARD --> GETR
    BOARD --> PATCHR
    BOARD --> RULES
    HEADER --> PATHS
    GETR --> GETF
    PATCHR --> PATCHF
    GETF --> SVC
    PATCHF --> SVC
    SVC --> TYPES
    RULES --> TYPES
    SVC --> FN
    SVC --> MT
    SVC --> TE
    FN --> MT
    FN --> TE
    FN --> EQ
    FN --> LOG
    UT -.->|covers| RULES
    AT -.->|covers| PATCHF
    AT -.->|covers| GETF
    RG -.->|covers| PATCHF
    E2E -.->|covers| PAGE
    style PAGE fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    style BOARD fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    style HEADER fill:#fef3c7,stroke:#d97706,color:#78350f
    style GETR fill:#ede9fe,stroke:#7c3aed,color:#3b0764
    style PATCHR fill:#ede9fe,stroke:#7c3aed,color:#3b0764
    style GETF fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    style PATCHF fill:#fef3c7,stroke:#d97706,color:#78350f
    style SVC fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    style RULES fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    style TYPES fill:#fef3c7,stroke:#d97706,color:#78350f
    style PATHS fill:#fef3c7,stroke:#d97706,color:#78350f
    style FN fill:#f3e8ff,stroke:#9333ea,color:#581c87
    style MT fill:#f3e8ff,stroke:#9333ea,color:#581c87
    style TE fill:#f3e8ff,stroke:#9333ea,color:#581c87
    style EQ fill:#f3e8ff,stroke:#9333ea,color:#581c87
    style LOG fill:#f3e8ff,stroke:#9333ea,color:#581c87
    style UT fill:#dcfce7,stroke:#16a34a,color:#14532d
    style AT fill:#dcfce7,stroke:#16a34a,color:#14532d
    style RG fill:#dcfce7,stroke:#16a34a,color:#14532d
    style E2E fill:#dcfce7,stroke:#16a34a,color:#14532d
```

## User journey

```mermaid
flowchart TD
    Start(["Lab Technician opens /tickets"])
    Load["System lists tickets in Reported, Triaged and InRepair columns plus a Resolved list"]
    Press["Technician presses Advance on a ticket"]
    Check{"Is the ticket unchanged and the next step valid?"}
    Err["System says the ticket changed and reloads the list"]
    Move["Card moves one column without reload and history shows the new step"]
    AC(["AC verified: AC-042 forward steps, AC-043 equipment restored, AC-044 permissions and closed tickets, AC-045 ticket board"])
    Start --> Load
    Load --> Press
    Press --> Check
    Check -->|Yes| Move
    Check -->|No| Err
    Err --> AC
    Move --> AC
    style Start fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    style AC fill:#dcfce7,stroke:#16a34a,color:#14532d
    style Err fill:#fee2e2,stroke:#dc2626,color:#7f1d1d
```
