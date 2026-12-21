# Plan diagrams: LAB-6 Cancel a booking and get a refund

## Flow

```mermaid
flowchart TD
    A(["Researcher opens My bookings"]) --> B["1. Migration us006_cancel_booking.sql with the cancel_booking function"]
    B --> C["2. Function locks the booking row and checks owner, status, version, started"]
    C --> D["3. Grants: revoke execute from public, anon, authenticated; grant to service_role"]
    D --> E["4. Add refundFor to quote-pricing.ts"]
    E --> F["5. Add version, cancellable, refundPreview to booking-type.ts"]
    F --> G["6. Create cancel-service.ts that calls the RPC cancel_booking"]
    G --> H["7. listMyBookings returns version, cancellable, refundPreview"]
    H --> I["8. Create cancel route POST with If-Match"]
    I --> J{"If-Match header present?"}
    J -->|no| K(["428 PRECONDITION_REQUIRED"])
    J -->|yes| L["9. GET bookings passes the injectable clock to listMyBookings"]
    L --> M["10. Cancel button and confirm dialog in My bookings"]
    M --> N["11. Tests with TC and AC tags"]
    N --> O["12. Tests create their own G-US006, U-US006, BK-US006 rows"]
    O --> P(["Row shows Cancelled and credits are refunded"])
```

## Sequence

```mermaid
sequenceDiagram
    autonumber
    actor R as Researcher
    participant UI as frontend/src/components/bookings/index.tsx
    participant API as POST /api/bookings/[bookingId]/cancel
    participant SVC as frontend/src/utils/cancel-service.ts
    participant RPC as cancel_booking function
    participant BK as bookings table
    participant LED as credit_ledger table
    participant LOG as activity_log table
    R->>UI: Press Cancel and confirm the dialog
    UI->>+API: POST cancel with If-Match version
    API->>+SVC: cancelBooking(actor, bookingId, ifMatch, now)
    SVC->>+RPC: rpc cancel_booking
    RPC->>BK: select row for update, then set status Cancelled and bump version
    BK-->>RPC: booking updated
    RPC->>LED: insert Refund row for the booking group
    LED-->>RPC: refund row saved
    RPC->>LOG: insert booking.cancel event
    LOG-->>RPC: event saved
    RPC-->>-SVC: booking and refund
    SVC-->>-API: result
    API-->>-UI: 200 booking and refund
    UI-->>R: Row shows Cancelled without reload
```

## Component

```mermaid
flowchart TD
    subgraph UI["UI layer"]
        BKUI["frontend/src/components/bookings/index.tsx"]
        BKTYPE["frontend/src/types/booking-type.ts"]
    end
    subgraph API["API layer"]
        CANCEL["POST /api/bookings/[bookingId]/cancel (frontend/src/app/api/bookings/[bookingId]/cancel/route.ts)"]
        LIST["GET /api/bookings (frontend/src/app/api/bookings/route.ts)"]
    end
    subgraph Service["Service layer"]
        CSVC["frontend/src/utils/cancel-service.ts"]
        BSVC["frontend/src/utils/booking-service.ts"]
        PRICE["frontend/src/utils/quote-pricing.ts"]
        CLOCK["frontend/src/utils/clock.ts"]
        ENV["frontend/src/utils/api-envelope.ts"]
        SVCCLIENT["frontend/src/utils/supabase/service.ts"]
    end
    subgraph DB["Database"]
        MIG["supabase/migrations/<version>_us006_cancel_booking.sql"]
        FN[("cancel_booking function")]
        BKT[("bookings table")]
        LEDT[("credit_ledger table")]
        LOGT[("activity_log table")]
    end
    subgraph Tests["Test coverage"]
        UNIT["frontend/tests/unit/quote-pricing.test.ts"]
        APIT["frontend/tests/api/cancel.api.test.ts"]
        FIX["frontend/tests/api/helpers/fixtures.ts"]
        E2E["frontend/playwright_tests/e2e/LAB-6.spec.ts"]
    end
    BKUI --> CANCEL
    BKUI --> LIST
    BKUI --> BKTYPE
    CANCEL --> CSVC
    CANCEL --> CLOCK
    CANCEL --> ENV
    LIST --> BSVC
    BSVC --> PRICE
    CSVC --> SVCCLIENT
    BSVC --> SVCCLIENT
    SVCCLIENT --> FN
    SVCCLIENT --> BKT
    MIG --> FN
    FN --> BKT
    FN --> LEDT
    FN --> LOGT
    UNIT -.->|covers| PRICE
    APIT -.->|covers| CANCEL
    FIX -.->|covers| FN
    E2E -.->|covers| BKUI
    style BKUI fill:#fef3c7,stroke:#d97706,color:#78350f
    style BKTYPE fill:#fef3c7,stroke:#d97706,color:#78350f
    style CANCEL fill:#ede9fe,stroke:#7c3aed,color:#3b0764
    style LIST fill:#ede9fe,stroke:#7c3aed,color:#3b0764
    style CSVC fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    style BSVC fill:#fef3c7,stroke:#d97706,color:#78350f
    style PRICE fill:#fef3c7,stroke:#d97706,color:#78350f
    style CLOCK fill:#fef3c7,stroke:#d97706,color:#78350f
    style ENV fill:#fef3c7,stroke:#d97706,color:#78350f
    style SVCCLIENT fill:#fef3c7,stroke:#d97706,color:#78350f
    style MIG fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    style FN fill:#f3e8ff,stroke:#9333ea,color:#581c87
    style BKT fill:#f3e8ff,stroke:#9333ea,color:#581c87
    style LEDT fill:#f3e8ff,stroke:#9333ea,color:#581c87
    style LOGT fill:#f3e8ff,stroke:#9333ea,color:#581c87
    style UNIT fill:#dcfce7,stroke:#16a34a,color:#14532d
    style APIT fill:#dcfce7,stroke:#16a34a,color:#14532d
    style FIX fill:#dcfce7,stroke:#16a34a,color:#14532d
    style E2E fill:#dcfce7,stroke:#16a34a,color:#14532d
```

## User journey

```mermaid
flowchart TD
    Start(["Researcher opens My bookings to cancel a booking and get credits back"])
    Step1["Presses Cancel on a booking"]
    Step2["Dialog says You will get 36 credits back"]
    Step3["Confirms; system calls POST /api/bookings/[bookingId]/cancel with If-Match"]
    Branch{{"Version still current?"}}
    Err["System shows an alert for VERSION_MISMATCH and refreshes the list"]
    AC(["AC verified: refund and cancel booking, AC-028, AC-029, AC-030, AC-031, AC-032, AC-033, AC-034"])
    Start --> Step1
    Step1 --> Step2
    Step2 --> Step3
    Step3 --> Branch
    Branch -- "Yes" --> AC
    Branch -- "No" --> Err
    Err --> Step1
    style Start fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    style AC fill:#dcfce7,stroke:#16a34a,color:#14532d
    style Err fill:#fee2e2,stroke:#dc2626,color:#7f1d1d
```
