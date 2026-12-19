# Plan diagrams: LAB-2 Browse the equipment catalog

## Flow

```mermaid
flowchart TD
    A([Researcher opens equipment catalog]) --> B[Add migration for equipment table, read policy and seed rows]
    B --> C[Add Equipment type in equipment-type.ts]
    C --> D[Add equipment-query.ts zod schema, category list and status list]
    D --> E[Add equipment-service.ts listEquipment filters]
    E --> F[Add GET /equipment route returning envelope]
    F --> G[Add text badge in badge.tsx]
    G --> H[Add equipment component with filter bar, list and empty state]
    H --> I[Modify equipment page to read search params]
    I --> J[Add tests for equipment]
    J --> K{Did the migration dry run read clean?}
    K -->|yes| L([Apply migration and run tests])
    K -->|no| M([Fix migration and dry run again])
```

## Sequence

```mermaid
sequenceDiagram
    autonumber
    actor U as Researcher
    participant P as frontend/src/app/(private)/equipment/page.tsx
    participant S as frontend/src/utils/equipment-service.ts
    participant DB as equipment table
    U->>P: Select category Imaging, search laser
    P->>S: listEquipment (category, status, q)
    S->>DB: select equipment columns filtered by category, status, name
    DB-->>S: matching equipment rows
    S-->>P: Equipment list
    P-->>U: Shows items or No equipment matches your filters
```

## Component

```mermaid
flowchart TD
    subgraph UI["UI layer"]
        PAGE["frontend/src/app/(private)/equipment/page.tsx"]
        LIST["frontend/src/components/equipment/index.tsx"]
        BADGE["frontend/src/components/ui/badge.tsx"]
    end
    subgraph API["API layer"]
        ROUTE["GET /equipment (frontend/src/app/api/equipment/route.ts)"]
    end
    subgraph Service["Service layer"]
        SVC["frontend/src/utils/equipment-service.ts"]
        QUERY["frontend/src/utils/equipment-query.ts"]
        TYPE["frontend/src/types/equipment-type.ts"]
    end
    subgraph DB["Database"]
        MIG["supabase/migrations/20261219000000_us002_equipment.sql"]
        TABLE[("equipment table")]
    end
    subgraph Tests["Test coverage"]
        UNIT["frontend/tests/unit/equipment-query.test.ts"]
        APIT["frontend/tests/api/equipment.test.ts"]
        E2E["frontend/playwright_tests/e2e/equipment.spec.ts"]
    end
    PAGE --> LIST
    LIST --> BADGE
    PAGE --> SVC
    ROUTE --> SVC
    SVC --> QUERY
    QUERY --> TYPE
    SVC --> TABLE
    MIG --> TABLE
    UNIT -.->|covers| QUERY
    APIT -.->|covers| ROUTE
    E2E -.->|covers| PAGE
    style PAGE fill:#fef3c7,stroke:#d97706,color:#78350f
    style LIST fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    style BADGE fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    style ROUTE fill:#ede9fe,stroke:#7c3aed,color:#3b0764
    style SVC fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    style QUERY fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    style TYPE fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    style MIG fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    style TABLE fill:#f3e8ff,stroke:#9333ea,color:#581c87
    style UNIT fill:#dcfce7,stroke:#16a34a,color:#14532d
    style APIT fill:#dcfce7,stroke:#16a34a,color:#14532d
    style E2E fill:#dcfce7,stroke:#16a34a,color:#14532d
```

## User journey

```mermaid
flowchart TD
    Start(["Researcher opens equipment catalog at /equipment"])
    Step1["Sees eight items with name, category, location, credits and status badge"]
    Step2["Selects category Imaging"]
    Step3["Searches laser in the search input"]
    Branch{{"Does any equipment match the filters?"}}
    Empty["Sees No equipment matches your filters and a Clear filters button"]
    Shown["Sees only the matching equipment"]
    AC(["AC verified: AC-005 eight items, AC-006 Imaging filter, AC-007 status and search, AC-008 empty state"])
    Start --> Step1
    Step1 --> Step2
    Step2 --> Step3
    Step3 --> Branch
    Branch -- "Yes" --> Shown
    Branch -- "No" --> Empty
    Shown --> AC
    Empty --> AC
    style Start fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    style AC fill:#dcfce7,stroke:#16a34a,color:#14532d
    style Empty fill:#fee2e2,stroke:#dc2626,color:#7f1d1d
```
