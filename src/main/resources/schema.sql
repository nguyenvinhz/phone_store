CREATE TABLE IF NOT EXISTS accounts(
 id BIGINT AUTO_INCREMENT PRIMARY KEY,
 email VARCHAR(120) UNIQUE NOT NULL,
 name VARCHAR(80) NOT NULL,
 password_hash VARCHAR(180) NOT NULL,
 role VARCHAR(20) NOT NULL DEFAULT 'BUYER',
 shop VARCHAR(80) UNIQUE,
 created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS google_identities(
 account_id BIGINT PRIMARY KEY,
 subject VARCHAR(255) CHARACTER SET ascii COLLATE ascii_bin UNIQUE NOT NULL,
 password_set BOOLEAN NOT NULL,
 linked_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(account_id) REFERENCES accounts(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS profiles(
 account_id BIGINT PRIMARY KEY,
 recipient VARCHAR(80) NOT NULL,
 phone CHAR(10) NOT NULL,
 address VARCHAR(250) NOT NULL,
 FOREIGN KEY(account_id) REFERENCES accounts(id)
);
CREATE TABLE IF NOT EXISTS email_challenges(
 email VARCHAR(120) NOT NULL,
 purpose VARCHAR(12) NOT NULL,
 proof CHAR(64) NOT NULL,
 issued DATETIME NOT NULL,
 expires DATETIME NOT NULL,
 attempts INT NOT NULL DEFAULT 0,
 PRIMARY KEY(email,purpose),
 INDEX(expires)
);
CREATE TABLE IF NOT EXISTS mail_limits(
 scope_key CHAR(64) NOT NULL,
 bucket BIGINT NOT NULL,
 requests INT NOT NULL,
 PRIMARY KEY(scope_key,bucket),
 INDEX(bucket)
);
CREATE TABLE IF NOT EXISTS models(
 id INT AUTO_INCREMENT PRIMARY KEY,
 brand VARCHAR(35) NOT NULL,
 name VARCHAR(90) UNIQUE NOT NULL,
 image VARCHAR(500) NOT NULL,
 screen VARCHAR(100) NOT NULL,
 cpu VARCHAR(90) NOT NULL,
 camera VARCHAR(100) NOT NULL,
 system_name VARCHAR(30) NOT NULL,
 active BOOLEAN NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS model_color_images(
 model INT NOT NULL,
 color VARCHAR(45) NOT NULL,
 image VARCHAR(500) NOT NULL,
 PRIMARY KEY(model,color),
 FOREIGN KEY(model) REFERENCES models(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS offers(
 id BIGINT AUTO_INCREMENT PRIMARY KEY,
 model INT NOT NULL,
 seller BIGINT NOT NULL,
 color VARCHAR(45) NOT NULL,
 storage INT NOT NULL,
 price BIGINT NOT NULL CHECK(price>0),
 original BIGINT NOT NULL,
 CHECK(original>=price),
 stock INT NOT NULL CHECK(stock>=0),
 active BOOLEAN NOT NULL DEFAULT 1,
 version INT NOT NULL DEFAULT 0,
 UNIQUE(model,seller,storage,color),
 FOREIGN KEY(model) REFERENCES models(id),
 FOREIGN KEY(seller) REFERENCES accounts(id)
);
CREATE TABLE IF NOT EXISTS catalog_imports(
 name VARCHAR(80) PRIMARY KEY
);
-- Last stock balance of each changed variant on a Vietnam calendar day.
CREATE TABLE IF NOT EXISTS inventory_daily(
 live BOOLEAN NOT NULL,
 offer BIGINT NOT NULL,
 stock_day DATE NOT NULL,
 units INT NOT NULL CHECK(units>=0),
 PRIMARY KEY(live,offer,stock_day),
 FOREIGN KEY(offer) REFERENCES offers(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS model_editions(
 model INT PRIMARY KEY,
 release_year SMALLINT NOT NULL,
 preowned BOOLEAN NOT NULL,
 FOREIGN KEY(model) REFERENCES models(id)
);
CREATE TABLE IF NOT EXISTS offer_references(
 offer BIGINT PRIMARY KEY,
 source_url VARCHAR(500) NOT NULL,
 reference_price BIGINT NOT NULL,
 observed_on DATE NOT NULL,
 source_available BOOLEAN NOT NULL,
 FOREIGN KEY(offer) REFERENCES offers(id)
);
CREATE TABLE IF NOT EXISTS checkouts(
 buyer BIGINT NOT NULL,
 token CHAR(36) NOT NULL,
 fingerprint CHAR(64) NOT NULL,
 PRIMARY KEY(buyer,token),
 FOREIGN KEY(buyer) REFERENCES accounts(id)
);
CREATE TABLE IF NOT EXISTS payos_payments(
 order_code BIGINT PRIMARY KEY,
 buyer BIGINT NOT NULL,
 token CHAR(36) NOT NULL,
 amount BIGINT NOT NULL CHECK(amount>0),
 state VARCHAR(16) NOT NULL DEFAULT 'PENDING',
 link_id VARCHAR(100) UNIQUE,
 checkout_url VARCHAR(500),
 expires BIGINT NOT NULL,
 checked_at BIGINT NOT NULL DEFAULT 0,
 UNIQUE(buyer,token),
 INDEX(state,checked_at),
 FOREIGN KEY(buyer,token) REFERENCES checkouts(buyer,token)
);
CREATE TABLE IF NOT EXISTS orders(
 code CHAR(15) PRIMARY KEY,
 buyer BIGINT NOT NULL,
 seller BIGINT NOT NULL,
 token CHAR(36) NOT NULL,
 recipient VARCHAR(80) NOT NULL,
 phone CHAR(10) NOT NULL,
 address VARCHAR(250) NOT NULL,
 note VARCHAR(300) NOT NULL,
 subtotal BIGINT NOT NULL,
 discount BIGINT NOT NULL,
 shipping BIGINT NOT NULL,
 status VARCHAR(30) NOT NULL,
 created DATETIME DEFAULT CURRENT_TIMESTAMP,
 delivered DATETIME,
 UNIQUE(buyer,token,seller),
 FOREIGN KEY(seller) REFERENCES accounts(id),
 FOREIGN KEY(buyer,token) REFERENCES checkouts(buyer,token)
);
CREATE TABLE IF NOT EXISTS order_lines(
 code CHAR(15) NOT NULL,
 offer BIGINT NOT NULL,
 label VARCHAR(200) NOT NULL,
 price BIGINT NOT NULL,
 qty INT NOT NULL,
 PRIMARY KEY(code,offer),
 FOREIGN KEY(code) REFERENCES orders(code),
 FOREIGN KEY(offer) REFERENCES offers(id)
);
CREATE TABLE IF NOT EXISTS pickup_locations(
 id BIGINT AUTO_INCREMENT PRIMARY KEY,
 name VARCHAR(90) NOT NULL,
 address VARCHAR(250) NOT NULL,
 hours VARCHAR(120) NOT NULL,
 active BOOLEAN NOT NULL DEFAULT 1,
 version INT NOT NULL DEFAULT 0,
 UNIQUE(name,address)
);
CREATE TABLE IF NOT EXISTS order_pickups(
 code CHAR(15) PRIMARY KEY,
 location_id BIGINT NOT NULL,
 location_name VARCHAR(90) NOT NULL,
 hours VARCHAR(120) NOT NULL,
 FOREIGN KEY(code) REFERENCES orders(code),
 FOREIGN KEY(location_id) REFERENCES pickup_locations(id)
);
CREATE TABLE IF NOT EXISTS pickup_holds(
 code CHAR(15) PRIMARY KEY,
 expires DATETIME NOT NULL,
 INDEX(expires),
 FOREIGN KEY(code) REFERENCES order_pickups(code)
);
CREATE TABLE IF NOT EXISTS delivery_deposits(
 code CHAR(15) PRIMARY KEY,
 amount BIGINT NOT NULL CHECK(amount>0),
 FOREIGN KEY(code) REFERENCES orders(code)
);
CREATE TABLE IF NOT EXISTS order_invoices(
 code CHAR(15) PRIMARY KEY,
 kind VARCHAR(12) NOT NULL,
 customer_name VARCHAR(160) NOT NULL,
 email VARCHAR(120) NOT NULL,
 tax_code VARCHAR(14),
 billing_address VARCHAR(250),
 source VARCHAR(16),
 invoice_number VARCHAR(35),
 issued_on DATE,
 lookup_url VARCHAR(700),
 provider_invoice_id VARCHAR(128),
 version INT NOT NULL DEFAULT 0,
 created DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(code) REFERENCES orders(code)
);
CREATE TABLE IF NOT EXISTS installment_requests(
 id BIGINT AUTO_INCREMENT PRIMARY KEY,
 buyer BIGINT NOT NULL,
 token CHAR(36) NOT NULL,
 offer BIGINT NOT NULL,
 label VARCHAR(200) NOT NULL,
 price BIGINT NOT NULL,
 method VARCHAR(12) NOT NULL,
 requested_months INT NOT NULL,
 requested_upfront BIGINT NOT NULL,
 recipient VARCHAR(80) NOT NULL,
 phone CHAR(10) NOT NULL,
 address VARCHAR(250) NOT NULL,
 pickup_location BIGINT,
 pickup_version INT,
 status VARCHAR(16) NOT NULL DEFAULT 'REQUESTED',
 provider VARCHAR(90),
 quoted_months INT,
 upfront BIGINT,
 monthly BIGINT,
 last_payment BIGINT,
 fees BIGINT,
 terms VARCHAR(300),
 reason VARCHAR(300),
 order_code CHAR(15) UNIQUE,
 settlement_ref VARCHAR(64),
 created DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 UNIQUE(buyer,token),
 UNIQUE(provider,settlement_ref),
 INDEX(buyer,offer,status),
 FOREIGN KEY(buyer) REFERENCES accounts(id),
 FOREIGN KEY(offer) REFERENCES offers(id),
 FOREIGN KEY(pickup_location) REFERENCES pickup_locations(id),
 FOREIGN KEY(order_code) REFERENCES orders(code)
);
CREATE TABLE IF NOT EXISTS warranty_cases(
 id BIGINT AUTO_INCREMENT PRIMARY KEY,
 buyer BIGINT NOT NULL,
 token CHAR(36) NOT NULL,
 code CHAR(15) NOT NULL,
 offer BIGINT NOT NULL,
 serial VARCHAR(32) NOT NULL,
 issue VARCHAR(500) NOT NULL,
 status VARCHAR(24) NOT NULL DEFAULT 'REQUESTED',
 created DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 UNIQUE(buyer,token),
 INDEX(code,offer,status),
 FOREIGN KEY(buyer) REFERENCES accounts(id),
 FOREIGN KEY(code,offer) REFERENCES order_lines(code,offer)
);
CREATE TABLE IF NOT EXISTS warranty_events(
 id BIGINT AUTO_INCREMENT PRIMARY KEY,
 case_id BIGINT NOT NULL,
 status VARCHAR(24) NOT NULL,
 note VARCHAR(300) NOT NULL,
 created DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(case_id) REFERENCES warranty_cases(id)
);
CREATE TABLE IF NOT EXISTS order_shipments(
 code CHAR(15) PRIMARY KEY,
 carrier VARCHAR(64) NOT NULL,
 tracking VARCHAR(48) NOT NULL,
 dispatched DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(carrier,tracking),
 FOREIGN KEY(code) REFERENCES orders(code)
);
-- offers.stock is the sellable total. The central balance is the unassigned remainder.
CREATE TABLE IF NOT EXISTS branch_stock(
 offer BIGINT NOT NULL,
 location_id BIGINT NOT NULL,
 units INT NOT NULL CHECK(units>=0),
 PRIMARY KEY(offer,location_id),
 FOREIGN KEY(offer) REFERENCES offers(id),
 FOREIGN KEY(location_id) REFERENCES pickup_locations(id)
);
CREATE TABLE IF NOT EXISTS branch_transfers(
 id BIGINT AUTO_INCREMENT PRIMARY KEY,
 offer BIGINT NOT NULL,
 from_id BIGINT NULL,
 to_id BIGINT NULL,
 qty INT NOT NULL CHECK(qty>0),
 operator_id BIGINT NOT NULL,
 reason VARCHAR(250) NOT NULL,
 created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 INDEX(offer,id),
 FOREIGN KEY(offer) REFERENCES offers(id),
 FOREIGN KEY(from_id) REFERENCES pickup_locations(id),
 FOREIGN KEY(to_id) REFERENCES pickup_locations(id),
 FOREIGN KEY(operator_id) REFERENCES accounts(id)
);
-- Preserve the original display name when a counter is renamed.
CREATE TABLE IF NOT EXISTS transfer_point_names(
 transfer_id BIGINT NOT NULL,
 location_id BIGINT NOT NULL,
 name VARCHAR(90) NOT NULL,
 PRIMARY KEY(transfer_id,location_id),
 FOREIGN KEY(transfer_id) REFERENCES branch_transfers(id) ON DELETE CASCADE,
 FOREIGN KEY(location_id) REFERENCES pickup_locations(id)
);
-- A transfer without a transit row was handed over in one step.
CREATE TABLE IF NOT EXISTS branch_transit(
 transfer_id BIGINT PRIMARY KEY,
 remaining INT NOT NULL CHECK(remaining>=0),
 INDEX(remaining),
 FOREIGN KEY(transfer_id) REFERENCES branch_transfers(id)
);
CREATE TABLE IF NOT EXISTS branch_receipts(
 id BIGINT AUTO_INCREMENT PRIMARY KEY,
 transfer_id BIGINT NOT NULL,
 operator_id BIGINT NOT NULL,
 qty INT NOT NULL CHECK(qty>0),
 to_source BOOLEAN NOT NULL,
 note VARCHAR(250) NOT NULL,
 created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 INDEX(transfer_id,id),
 FOREIGN KEY(transfer_id) REFERENCES branch_transit(transfer_id),
 FOREIGN KEY(operator_id) REFERENCES accounts(id)
);
-- Damaged and missing units are outside sellable stock and incoming supply.
CREATE TABLE IF NOT EXISTS branch_incidents(
 id BIGINT AUTO_INCREMENT PRIMARY KEY,
 transfer_id BIGINT NOT NULL,
 operator_id BIGINT NOT NULL,
 kind VARCHAR(10) NOT NULL CHECK(kind IN ('DAMAGED','MISSING')),
 qty INT NOT NULL CHECK(qty>0),
 unresolved INT NOT NULL,
 CHECK(unresolved>=0 AND unresolved<=qty),
 note VARCHAR(250) NOT NULL,
 created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 INDEX(transfer_id,unresolved),
 FOREIGN KEY(transfer_id) REFERENCES branch_transit(transfer_id),
 FOREIGN KEY(operator_id) REFERENCES accounts(id)
);
CREATE TABLE IF NOT EXISTS branch_decisions(
 id BIGINT AUTO_INCREMENT PRIMARY KEY,
 incident_id BIGINT NOT NULL,
 operator_id BIGINT NOT NULL,
 outcome VARCHAR(12) NOT NULL CHECK(outcome IN ('SOURCE','DESTINATION','LOSS')),
 qty INT NOT NULL CHECK(qty>0),
 note VARCHAR(250) NOT NULL,
 created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 INDEX(incident_id,id),
 FOREIGN KEY(incident_id) REFERENCES branch_incidents(id),
 FOREIGN KEY(operator_id) REFERENCES accounts(id)
);
CREATE TABLE IF NOT EXISTS branch_allocations(
 code CHAR(15) NOT NULL,
 offer BIGINT NOT NULL,
 location_id BIGINT NOT NULL,
 qty INT NOT NULL CHECK(qty>0),
 PRIMARY KEY(code,offer,location_id),
 FOREIGN KEY(code,offer) REFERENCES order_lines(code,offer) ON DELETE CASCADE,
 FOREIGN KEY(location_id) REFERENCES pickup_locations(id)
);
CREATE TABLE IF NOT EXISTS carrier_updates(
 code CHAR(15) PRIMARY KEY,
 state VARCHAR(50) NOT NULL,
 detail VARCHAR(140) NOT NULL,
 event_at BIGINT NOT NULL,
 checked_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(code) REFERENCES order_shipments(code) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS order_events(
 id BIGINT AUTO_INCREMENT PRIMARY KEY,
 code CHAR(15) NOT NULL,
 status VARCHAR(30) NOT NULL,
 actor BIGINT NOT NULL,
 reason VARCHAR(300) NOT NULL,
 created DATETIME DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(code) REFERENCES orders(code),
 FOREIGN KEY(actor) REFERENCES accounts(id)
);
CREATE TABLE IF NOT EXISTS reviews(
 code CHAR(15) NOT NULL,
 offer BIGINT NOT NULL,
 rating INT NOT NULL CHECK(rating between 1 and 5),
 body VARCHAR(500) NOT NULL,
 created DATETIME DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(code,offer),
 FOREIGN KEY(code,offer) REFERENCES order_lines(code,offer)
);
CREATE TABLE IF NOT EXISTS trade_ins(
 id BIGINT AUTO_INCREMENT PRIMARY KEY,
 buyer BIGINT NOT NULL,
 token CHAR(36) NOT NULL,
 device VARCHAR(100) NOT NULL,
 storage INT NOT NULL,
 device_condition VARCHAR(16) NOT NULL,
 target_model INT,
 note VARCHAR(500) NOT NULL,
 status VARCHAR(25) NOT NULL DEFAULT 'SUBMITTED',
 amount BIGINT CHECK(amount > 0),
 decision_note VARCHAR(300),
 closing_note VARCHAR(300),
 created DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 UNIQUE(buyer,token),
 INDEX(buyer,id),
 INDEX(status,id),
 FOREIGN KEY(buyer) REFERENCES accounts(id),
 FOREIGN KEY(target_model) REFERENCES models(id)
);
CREATE TABLE IF NOT EXISTS trade_in_final_quotes(
 trade_id BIGINT PRIMARY KEY,
 amount BIGINT NOT NULL CHECK(amount>0),
 note VARCHAR(300) NOT NULL,
 created DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(trade_id) REFERENCES trade_ins(id)
);

-- A positive list separates stock counted by the owner from old fixtures.
CREATE TABLE IF NOT EXISTS store_profile(
 id INT PRIMARY KEY,
 business_name VARCHAR(150) NOT NULL DEFAULT '',
 tax_code VARCHAR(30) NOT NULL DEFAULT '',
 address VARCHAR(250) NOT NULL DEFAULT '',
 phone VARCHAR(18) NOT NULL DEFAULT '',
 email VARCHAR(120) NOT NULL DEFAULT '',
 warranty VARCHAR(1200) NOT NULL DEFAULT '',
 taking_orders BOOLEAN NOT NULL DEFAULT FALSE,
 version INT NOT NULL DEFAULT 0
);
INSERT IGNORE INTO store_profile(id) VALUES(1);
CREATE TABLE IF NOT EXISTS verified_offers(
 offer BIGINT PRIMARY KEY,
 verified_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(offer) REFERENCES offers(id)
);
CREATE TABLE IF NOT EXISTS verified_locations(
 location_id BIGINT PRIMARY KEY,
 FOREIGN KEY(location_id) REFERENCES pickup_locations(id)
);
CREATE TABLE IF NOT EXISTS live_orders(
 code CHAR(15) PRIMARY KEY,
 FOREIGN KEY(code) REFERENCES orders(code)
);
CREATE TABLE IF NOT EXISTS stock_requests(
 buyer BIGINT NOT NULL,
 offer BIGINT NOT NULL,
 created DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(buyer,offer),
 FOREIGN KEY(buyer) REFERENCES accounts(id),
 FOREIGN KEY(offer) REFERENCES offers(id)
);

CREATE TABLE IF NOT EXISTS staff_assignments(
 account_id BIGINT PRIMARY KEY,
 job VARCHAR(20) NOT NULL CHECK(job IN ('INVENTORY','SALES','SUPPORT')),
 FOREIGN KEY(account_id) REFERENCES accounts(id)
);
-- Store-owned logins remain identifiable even when the owner revokes their assignment.
CREATE TABLE IF NOT EXISTS managed_staff(
 account_id BIGINT PRIMARY KEY,
 job VARCHAR(20) UNIQUE NOT NULL CHECK(job IN ('INVENTORY','SALES','SUPPORT')),
 FOREIGN KEY(account_id) REFERENCES accounts(id)
);
CREATE TABLE IF NOT EXISTS inventory_imports(
 id BIGINT AUTO_INCREMENT PRIMARY KEY,
 operator_id BIGINT NOT NULL,
 created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(operator_id) REFERENCES accounts(id)
);
CREATE TABLE IF NOT EXISTS inventory_changes(
 import_id BIGINT NOT NULL,
 offer BIGINT NOT NULL,
 previous_price BIGINT,
 previous_stock INT,
 price BIGINT NOT NULL,
 stock INT NOT NULL,
 PRIMARY KEY(import_id,offer),
 FOREIGN KEY(import_id) REFERENCES inventory_imports(id),
 FOREIGN KEY(offer) REFERENCES offers(id)
);
CREATE TABLE IF NOT EXISTS stock_adjustments(
 id BIGINT AUTO_INCREMENT PRIMARY KEY,
 offer BIGINT NOT NULL,
 operator_id BIGINT NOT NULL,
 kind VARCHAR(12) NOT NULL,
 previous_stock INT NOT NULL,
 stock INT NOT NULL,
 reason VARCHAR(250) NOT NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 INDEX(offer,id),
 FOREIGN KEY(offer) REFERENCES offers(id),
 FOREIGN KEY(operator_id) REFERENCES accounts(id)
);
CREATE TABLE IF NOT EXISTS order_staff_notes(
 id BIGINT AUTO_INCREMENT PRIMARY KEY,
 code CHAR(15) NOT NULL,
 operator_id BIGINT NOT NULL,
 body VARCHAR(500) NOT NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 INDEX(code,id),
 FOREIGN KEY(code) REFERENCES orders(code),
 FOREIGN KEY(operator_id) REFERENCES accounts(id)
);

-- Training data never changes physical counts, paid orders or the publishable price list.
CREATE TABLE IF NOT EXISTS sample_settings(
 id INT PRIMARY KEY,
 enabled BOOLEAN NOT NULL DEFAULT FALSE
);
INSERT IGNORE INTO sample_settings(id,enabled)
 SELECT id,NOT taking_orders AND NOT EXISTS(SELECT 1 FROM verified_offers) FROM store_profile WHERE id=1;
CREATE TABLE IF NOT EXISTS sample_inventory(
 offer BIGINT PRIMARY KEY,
 price BIGINT NOT NULL CHECK(price>0),
 original BIGINT NOT NULL,
 CHECK(original>=price),
 stock INT NOT NULL CHECK(stock>0),
 FOREIGN KEY(offer) REFERENCES offers(id) ON DELETE CASCADE
);

-- Simulated sales have their own stock movements and never enter the payment ledger.
CREATE TABLE IF NOT EXISTS sample_order_stock(
 offer BIGINT PRIMARY KEY,
 available INT NOT NULL CHECK(available>=0),
 FOREIGN KEY(offer) REFERENCES sample_inventory(offer) ON DELETE CASCADE
);
-- Revisions are independent of real stock, including on existing installations.
CREATE TABLE IF NOT EXISTS sample_stock_revisions(
 offer BIGINT PRIMARY KEY,
 revision INT NOT NULL,
 FOREIGN KEY(offer) REFERENCES sample_order_stock(offer) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS sample_inventory_imports(
 id BIGINT AUTO_INCREMENT PRIMARY KEY,
 operator_id BIGINT NOT NULL,
 created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(operator_id) REFERENCES accounts(id)
);
CREATE TABLE IF NOT EXISTS sample_inventory_changes(
 import_id BIGINT NOT NULL,
 offer BIGINT NOT NULL,
 previous_price BIGINT NOT NULL,
 previous_stock INT NOT NULL,
 price BIGINT NOT NULL,
 stock INT NOT NULL,
 PRIMARY KEY(import_id,offer),
 FOREIGN KEY(import_id) REFERENCES sample_inventory_imports(id),
 FOREIGN KEY(offer) REFERENCES sample_order_stock(offer)
);
CREATE TABLE IF NOT EXISTS sample_orders(
 code VARCHAR(24) PRIMARY KEY,
 buyer BIGINT,
 token CHAR(36) NOT NULL,
 fingerprint CHAR(64) NOT NULL,
 method VARCHAR(10) NOT NULL,
 pickup_name VARCHAR(90),
 subtotal BIGINT NOT NULL,
 shipping BIGINT NOT NULL,
 discount BIGINT NOT NULL,
 deposit BIGINT NOT NULL,
 status VARCHAR(24) NOT NULL,
 created DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 expires DATETIME,
 UNIQUE(buyer,token),
 INDEX(buyer,created),
 CHECK(buyer IS NOT NULL OR code IN ('MAU-GIU-MAY','MAU-GIAO-NHANH')),
 INDEX(status,expires),
 FOREIGN KEY(buyer) REFERENCES accounts(id)
);
CREATE TABLE IF NOT EXISTS sample_order_lines(
 code VARCHAR(24) NOT NULL,
 offer BIGINT NOT NULL,
 label VARCHAR(200) NOT NULL,
 price BIGINT NOT NULL CHECK(price>0),
 qty INT NOT NULL CHECK(qty BETWEEN 1 AND 10),
 PRIMARY KEY(code,offer),
 FOREIGN KEY(code) REFERENCES sample_orders(code),
 FOREIGN KEY(offer) REFERENCES sample_order_stock(offer)
);
CREATE TABLE IF NOT EXISTS sample_order_events(
 id BIGINT AUTO_INCREMENT PRIMARY KEY,
 code VARCHAR(24) NOT NULL,
 status VARCHAR(24) NOT NULL,
 actor BIGINT,
 created DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 FOREIGN KEY(code) REFERENCES sample_orders(code),
 FOREIGN KEY(actor) REFERENCES accounts(id)
);
CREATE TABLE IF NOT EXISTS sample_order_notes(
 event_id BIGINT PRIMARY KEY,
 note VARCHAR(300) NOT NULL,
 FOREIGN KEY(event_id) REFERENCES sample_order_events(id) ON DELETE CASCADE
);

-- Training requests only reference simulated orders and catalog variants.
CREATE TABLE IF NOT EXISTS sample_service_cases(
 id BIGINT AUTO_INCREMENT PRIMARY KEY,
 buyer BIGINT NOT NULL,
 token CHAR(36) NOT NULL,
 fingerprint CHAR(64) NOT NULL,
 kind VARCHAR(20) NOT NULL,
 status VARCHAR(24) NOT NULL,
 order_code VARCHAR(24),
 offer BIGINT,
 label VARCHAR(220) NOT NULL,
 detail VARCHAR(300) NOT NULL,
 price BIGINT NOT NULL,
 months INT NOT NULL DEFAULT 0,
 upfront BIGINT NOT NULL DEFAULT 0,
 amount BIGINT,
 created DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 updated DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
 UNIQUE(buyer,token),
 INDEX(kind,updated),
 INDEX(buyer,kind,order_code,offer),
 FOREIGN KEY(buyer) REFERENCES accounts(id),
 FOREIGN KEY(offer) REFERENCES sample_order_stock(offer),
 FOREIGN KEY(order_code) REFERENCES sample_orders(code)
);
CREATE TABLE IF NOT EXISTS sample_service_events(
 id BIGINT AUTO_INCREMENT PRIMARY KEY,
 case_id BIGINT NOT NULL,
 actor BIGINT NOT NULL,
 status VARCHAR(24) NOT NULL,
 amount BIGINT,
 note VARCHAR(300) NOT NULL,
 created DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 FOREIGN KEY(case_id) REFERENCES sample_service_cases(id),
 FOREIGN KEY(actor) REFERENCES accounts(id)
);
CREATE TABLE IF NOT EXISTS listing_prices(
 offer BIGINT PRIMARY KEY,
 price BIGINT NOT NULL CHECK(price>0),
 FOREIGN KEY(offer) REFERENCES offers(id)
);
CREATE TABLE IF NOT EXISTS preorders(
 code VARCHAR(20) PRIMARY KEY,
 buyer BIGINT NOT NULL,
 token CHAR(36) NOT NULL,
 request_body TEXT NOT NULL,
 preference VARCHAR(20) NOT NULL,
 status VARCHAR(20) NOT NULL DEFAULT 'REQUESTED',
 reply VARCHAR(350) NOT NULL DEFAULT '',
 staff BIGINT,
 created DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 updated DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 UNIQUE KEY repeat_submission(buyer,token),
 INDEX inbox(status,updated),
 FOREIGN KEY(buyer) REFERENCES accounts(id),
 FOREIGN KEY(staff) REFERENCES accounts(id)
);
CREATE TABLE IF NOT EXISTS preorder_lines(
 code VARCHAR(20) NOT NULL,
 offer BIGINT NOT NULL,
 label VARCHAR(240) NOT NULL,
 price BIGINT NOT NULL,
 qty INT NOT NULL CHECK(qty BETWEEN 1 AND 10),
 PRIMARY KEY(code,offer),
 FOREIGN KEY(code) REFERENCES preorders(code),
 FOREIGN KEY(offer) REFERENCES offers(id)
);
-- Online order intake is separate from counted devices and paid orders.
CREATE TABLE IF NOT EXISTS online_inventory(
 offer BIGINT PRIMARY KEY,
 capacity INT NOT NULL CHECK(capacity BETWEEN 0 AND 9999),
 available INT NOT NULL,
 CHECK(available BETWEEN 0 AND capacity),
 FOREIGN KEY(offer) REFERENCES offers(id)
);
CREATE TABLE IF NOT EXISTS appointment_areas(
 location_id BIGINT PRIMARY KEY,
 FOREIGN KEY(location_id) REFERENCES pickup_locations(id)
);
CREATE TABLE IF NOT EXISTS online_orders(
 code VARCHAR(20) PRIMARY KEY,
 recipient VARCHAR(80) NOT NULL,
 phone VARCHAR(10) NOT NULL,
 address VARCHAR(250) NOT NULL,
 pickup_name VARCHAR(90),
 hours VARCHAR(120),
 coupon VARCHAR(12) NOT NULL,
 expires DATETIME NOT NULL,
 INDEX(expires),
 FOREIGN KEY(code) REFERENCES preorders(code)
);
CREATE TABLE IF NOT EXISTS online_holds(
 code VARCHAR(20) NOT NULL,
 offer BIGINT NOT NULL,
 qty INT NOT NULL,
 PRIMARY KEY(code,offer),
 FOREIGN KEY(code) REFERENCES online_orders(code),
 FOREIGN KEY(offer) REFERENCES online_inventory(offer)
);
CREATE TABLE IF NOT EXISTS opening_stock(
 offer BIGINT PRIMARY KEY,
 units INT NOT NULL CHECK(units>=0),
 opened DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(offer) REFERENCES offers(id)
);
CREATE TABLE IF NOT EXISTS deposit_holds(
 code CHAR(15) PRIMARY KEY,
 expires DATETIME NOT NULL,
 INDEX(expires),
 FOREIGN KEY(code) REFERENCES orders(code)
);
CREATE TABLE IF NOT EXISTS internal_orders(
 code CHAR(15) PRIMARY KEY,
 FOREIGN KEY(code) REFERENCES orders(code)
);
CREATE TABLE IF NOT EXISTS practice_orders(
 code VARCHAR(18) PRIMARY KEY,
 recipient VARCHAR(80) NOT NULL,
 phone VARCHAR(24) NOT NULL,
 address VARCHAR(200) NOT NULL,
 pickup_name VARCHAR(100),
 shipping INT NOT NULL,
 discount INT NOT NULL,
 deposit BIGINT NOT NULL,
 created DATETIME(3) NOT NULL
);
CREATE TABLE IF NOT EXISTS practice_lines(
 code VARCHAR(18) NOT NULL,
 offer BIGINT NOT NULL,
 label VARCHAR(200) NOT NULL,
 image VARCHAR(500) NOT NULL,
 price BIGINT NOT NULL,
 qty INT NOT NULL,
 PRIMARY KEY(code,offer),
 FOREIGN KEY(code) REFERENCES practice_orders(code)
);
CREATE TABLE IF NOT EXISTS practice_events(
 code VARCHAR(18) NOT NULL,
 step_no INT NOT NULL,
 status VARCHAR(30) NOT NULL,
 reason VARCHAR(300) NOT NULL,
 created DATETIME(3) NOT NULL,
 actor BIGINT,
 PRIMARY KEY(code,step_no),
 FOREIGN KEY(code) REFERENCES practice_orders(code)
);
CREATE TABLE IF NOT EXISTS trial_orders(
 code CHAR(15) PRIMARY KEY,
 allocated BOOLEAN NOT NULL,
 deposit_confirmed BOOLEAN NOT NULL,
 FOREIGN KEY(code) REFERENCES orders(code)
);
