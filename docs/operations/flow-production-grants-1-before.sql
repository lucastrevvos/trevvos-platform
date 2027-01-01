-- Run as trevvos_prod_owner BEFORE the migrations.
-- The trigger in 20270101190000 locks identity.users, which needs UPDATE on some column.
-- Without this, creating a session fails for every product, including KM One login.
GRANT UPDATE (email, display_name) ON identity.users TO trevvos_prod_app;
