# Phase 4D — Procurement Recommendation Engine Expected Outputs

Reference anchor timestamp: `asOf = 2026-12-06T00:00:00.000Z`.
All monetary values are in **INR integer minor units (paise)** and labelled `SIMULATED`.

| Scenario | Description | ADU | Lead / Review (d) | Safety Stock | Target Stock | Confirmed Inbound (Horizon) | Projected Stock @ Delivery | Residual Need | Suggested Order | Est. Cost (minor) | Status | Key Reason Codes |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- | :--- |
| **1** | Standard replenishment + pack-size rounding (pack=20, MOQ=50) | 10 | 5 / 7 | 50 | 170 | 0 | 30 | 90 | **100** | 125,000 | `ORDER_RECOMMENDED` | `ORDER_RECOMMENDED_BELOW_TARGET`, `PROJECTED_SAFETY_STOCK_BREACH_BEFORE_DELIVERY`, `PACK_SIZE_ROUNDING_APPLIED` |
| **2** | MOQ (55) binds on small residual (15) + pack-size (20) | 10 | 5 / 7 | 50 | 170 | 0 | 105 | 15 | **60** | 75,000 | `ORDER_RECOMMENDED` | `ORDER_RECOMMENDED_BELOW_TARGET`, `MOQ_CONSTRAINT_APPLIED`, `PACK_SIZE_ROUNDING_APPLIED` |
| **3** | Sufficient stock (usable=200) — MOQ not applied | 10 | 5 / 7 | 50 | 170 | 0 | 150 | 0 | **0** | 0 | `NO_ORDER_NEEDED` | `SUFFICIENT_STOCK_NO_ORDER` |
| **4** | Confirmed PO (40 @ Day 3) + Approved Transfer (30 @ Day 8) | 10 | 5 / 7 | 50 | 170 | 70 | 30 | 60 | **60** | 75,000 | `ORDER_RECOMMENDED` | `ORDER_RECOMMENDED_BELOW_TARGET`, `CONFIRMED_PO_SUPPLY_ACCOUNTED`, `APPROVED_INCOMING_TRANSFER_ACCOUNTED` |
| **5** | Unapproved transfers (`PROPOSED`/`PENDING_APPROVAL`) & `DRAFT`/`SUBMITTED` POs excluded | 10 | 5 / 7 | 50 | 170 | 0 | 0 | 120 | **120** | 150,000 | `ORDER_RECOMMENDED` | `UNAPPROVED_TRANSFERS_EXCLUDED`, `UNCONFIRMED_PURCHASE_ORDERS_EXCLUDED`, `PROJECTED_STOCKOUT_BEFORE_DELIVERY` |
| **6** | Anti-double-counting (duplicate PO, `RECEIVED` PO, `COMPLETED` transfer, outgoing `RESERVED` transfer, `inTransitInboundQuantity` ignored) | 10 | 5 / 7 | 50 | 170 | 30 | 50 | 70 | **70** | 87,500 | `ORDER_RECOMMENDED` | `DUPLICATE_SUPPLY_DEDUPLICATED`, `OUTGOING_TRANSFER_ALREADY_REFLECTED_IN_USABLE` |
| **7** | Overdue unreceived PO (40) & missing-ETA PO (25) excluded + flagged | 10 | 5 / 7 | 50 | 170 | 0 | 10 | 110 | **110** | 137,500 | `REVIEW_REQUIRED` | `OVERDUE_UNRECEIVED_SUPPLY_EXCLUDED`, `CONFIRMED_SUPPLY_MISSING_ETA` |
| **8** | Missing supplier lead time -> fallback (6d) | 10 | 6 / 7 | 50 | 180 | 0 | 0 | 120 | **120** | 150,000 | `REVIEW_REQUIRED` | `SUPPLIER_LEAD_TIME_MISSING`, `PROJECTED_STOCKOUT_BEFORE_DELIVERY` |
| **9** | No active compatible supplier -> fallback lead (5d), null cost | 10 | 5 / 7 | 50 | 170 | 0 | -10 | 130 | **130** | `null` | `SUPPLIER_UNAVAILABLE` | `NO_AVAILABLE_SUPPLIER`, `SUPPLIER_COST_DATA_MISSING`, `SUPPLIER_INACTIVE_OR_INCOMPATIBLE` |
| **10a** | Zero demand (default `allowOrderOnZeroDemand: false`) | 0 | 5 / 7 | 50 | 50 | 0 | 20 | 30 | **0** | 0 | `REVIEW_REQUIRED` | `ZERO_DEMAND_HISTORY`, `SAFETY_STOCK_BELOW_THRESHOLD_WITH_ZERO_DEMAND` |
| **10b** | Zero demand (`allowOrderOnZeroDemand: true`) | 0 | 5 / 7 | 50 | 50 | 0 | 20 | 30 | **30** | 37,500 | `ORDER_RECOMMENDED` | `ORDER_RECOMMENDED_BELOW_TARGET`, `ZERO_DEMAND_HISTORY` |
| **11** | Insufficient forecast history (2 valid days, 2 missing days) | 20 | 5 / 7 | 60 | 300 | 0 | -50 | 250 | **250** | 312,500 | `REVIEW_REQUIRED` | `INSUFFICIENT_FORECAST_HISTORY`, `PROJECTED_STOCKOUT_BEFORE_DELIVERY` |
