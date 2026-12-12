
-- migrate:up

ALTER TABLE public.drivers
    ADD COLUMN user_id UUID NOT NULL;

ALTER TABLE public.drivers
    ADD CONSTRAINT fk_drivers_user
        FOREIGN KEY (user_id)
        REFERENCES identity.users(id);

ALTER TABLE public.drivers
    ADD CONSTRAINT uq_drivers_user
        UNIQUE (user_id);

-- migrate:down

ALTER TABLE public.drivers
    DROP CONSTRAINT uq_drivers_user;

ALTER TABLE public.drivers
    DROP CONSTRAINT fk_drivers_user;

ALTER TABLE public.drivers
    DROP COLUMN user_id;
