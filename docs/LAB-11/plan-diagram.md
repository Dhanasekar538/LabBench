# Plan diagrams: LAB-11

## Flow

```mermaid
flowchart TD
    S([Lab manager needs the utilization report and activity feed]) --> T1[Add the response types report-type and activity-type]
    T1 --> T2[Parse and validate the report query: from, to, groupBy, format]
    T2 --> T3[Compute utilization rows from Confirmed bookings, percent to 1 decimal]
    T3 --> T4[Write the CSV text with header row and apostrophe prefix]
    T4 --> T5[Read equipment, lab groups and Confirmed bookings in pages with the service client]
    T5 --> T6[Create the reports utilization route with requireRole, envelope or CSV]
    T6 --> T7[Encode and decode the activity cursor, validated at and id]
    T7 --> T8[Read events from activity_log ordered by at then id descending]
    T8 --> T9[Create the activity route with requireRole, events and nextCursor]
    T9 --> T10[Build the report screen: date inputs, Run report, table, bar chart, Download CSV]
    T10 --> T11[Build the activity screen: events newest first with Load more]
    T11 --> T12[Add paths to routes and show Reports and Activity links to Lab Manager and Auditor]
    T12 --> T13[Cover the behaviour with unit, api and e2e tests]
    T13 --> E([Report and activity feed delivered])
```

## Sequence

```mermaid
sequenceDiagram
    autonumber
    actor U as Lab manager
    participant P as frontend/src/components/reports/index.tsx
    participant API as GET /api/reports/utilization
    participant EQ as equipment table
    participant BK as bookings table
    participant AP as frontend/src/components/activity/index.tsx
    participant ACT as GET /api/activity
    participant LOG as activity_log table
    U->>P: set date range and press Run report
    P->>+API: request report (from, to)
    API->>EQ: select equipment id and name
    EQ-->>API: equipment rows
    API->>BK: select Confirmed bookings in range
    BK-->>API: booking rows
    API-->>-P: utilization rows in the envelope
    P-->>U: table, bar chart and Download CSV
    U->>AP: open the activity page
    AP->>+ACT: request events (cursor)
    ACT->>LOG: select events newest first, 21 rows
    LOG-->>ACT: event rows
    ACT-->>-AP: events and nextCursor
    AP-->>U: events newest first with Load more
```

## Component

```mermaid
flowchart TD
    subgraph UI["UI layer"]
        RP["frontend/src/app/(private)/reports/page.tsx"]
        AP["frontend/src/app/(private)/activity/page.tsx"]
        RC["frontend/src/components/reports/index.tsx"]
        AC["frontend/src/components/activity/index.tsx"]
        HD["frontend/src/components/hoc/header.tsx"]
        RT["frontend/src/utils/routes.ts"]
    end
    subgraph API["API layer"]
        RR["GET /api/reports/utilization (frontend/src/app/api/reports/utilization/route.ts)"]
        AR["GET /api/activity (frontend/src/app/api/activity/route.ts)"]
    end
    subgraph SVC["Service layer"]
        RQ["frontend/src/utils/report-query.ts"]
        RS["frontend/src/utils/report-service.ts"]
        RU["frontend/src/utils/report-rules.ts"]
        CSV["frontend/src/utils/report-csv.ts"]
        CUR["frontend/src/utils/activity-cursor.ts"]
        AS["frontend/src/utils/activity-service.ts"]
        RTY["frontend/src/types/report-type.ts"]
        ATY["frontend/src/types/activity-type.ts"]
    end
    subgraph DB["Database"]
        EQ[("equipment table")]
        LG[("lab_groups table")]
        BK[("bookings table")]
        LOG[("activity_log table")]
    end
    subgraph Tests["Test coverage"]
        T1["frontend/tests/unit/report-query.test.ts"]
        T2["frontend/tests/unit/report-rules.test.ts"]
        T3["frontend/tests/unit/report-csv.test.ts"]
        T4["frontend/tests/unit/activity-cursor.test.ts"]
        T5["frontend/tests/api/reports.api.test.ts"]
        T6["frontend/tests/api/activity.api.test.ts"]
        T7["frontend/playwright_tests/e2e/LAB-11.spec.ts"]
    end
    RP --> RC
    AP --> AC
    HD --> RT
    RC --> RR
    AC --> AR
    RR --> RQ
    RR --> RS
    RR --> CSV
    RS --> RU
    RS --> RTY
    AR --> CUR
    AR --> AS
    AS --> ATY
    RS --> EQ
    RS --> LG
    RS --> BK
    AS --> LOG
    T1 -.->|covers| RQ
    T2 -.->|covers| RU
    T3 -.->|covers| CSV
    T4 -.->|covers| CUR
    T5 -.->|covers| RR
    T6 -.->|covers| AR
    T7 -.->|covers| RC
    T7 -.->|covers| AC
    style RP fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    style AP fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    style RC fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    style AC fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    style HD fill:#fef3c7,stroke:#d97706,color:#78350f
    style RT fill:#fef3c7,stroke:#d97706,color:#78350f
    style RR fill:#ede9fe,stroke:#7c3aed,color:#3b0764
    style AR fill:#ede9fe,stroke:#7c3aed,color:#3b0764
    style EQ fill:#f3e8ff,stroke:#9333ea,color:#581c87
    style LG fill:#f3e8ff,stroke:#9333ea,color:#581c87
    style BK fill:#f3e8ff,stroke:#9333ea,color:#581c87
    style LOG fill:#f3e8ff,stroke:#9333ea,color:#581c87
```

## User journey

```mermaid
flowchart TD
    Start(["Lab manager opens /reports"])
    Range["Set a date range and press Run report"]
    Valid{"Range valid and 92 days or less?"}
    Err["System shows the 400 VALIDATION_ERROR message and keeps the dates"]
    Show["System shows table, bar chart with text values and Download CSV"]
    Csv["Download the CSV export"]
    Feed["Open /activity and read events newest first, Load more"]
    Done(["Acceptance criteria verified: AC-049, AC-050, AC-051, AC-052, AC-053, AC-054"])
    Start --> Range
    Range --> Valid
    Valid -- "Yes" --> Show
    Valid -- "No" --> Err
    Err --> Range
    Show --> Csv
    Csv --> Feed
    Feed --> Done
    style Start fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    style Done fill:#dcfce7,stroke:#16a34a,color:#14532d
    style Err fill:#fee2e2,stroke:#dc2626,color:#7f1d1d
```
