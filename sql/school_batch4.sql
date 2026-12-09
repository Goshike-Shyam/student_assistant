CREATE TABLE IF NOT EXISTS public.school_signups (
  id BIGSERIAL PRIMARY KEY,
  email VARCHAR(255) NOT NULL,
  school_name VARCHAR(150),
  city VARCHAR(100),
  boards TEXT,
  admin_name VARCHAR(100),
  password_hash VARCHAR(255),
  token_hash VARCHAR(64) UNIQUE,
  expires_at TIMESTAMPTZ,
  consent_version VARCHAR(10),
  consent_ip VARCHAR(64),
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_school_signups_email
  ON public.school_signups (email);
CREATE INDEX IF NOT EXISTS idx_school_signups_expires_at
  ON public.school_signups (expires_at);

CREATE TABLE IF NOT EXISTS public.school_consents (
  id BIGSERIAL PRIMARY KEY,
  school_id BIGINT NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  terms_version VARCHAR(10),
  accepted_by VARCHAR(255),
  accepted_at TIMESTAMPTZ DEFAULT now(),
  ip VARCHAR(64),
  declaration TEXT
);

CREATE TABLE IF NOT EXISTS public.school_leads (
  id BIGSERIAL PRIMARY KEY,
  school_name VARCHAR(150),
  contact_name VARCHAR(100),
  email VARCHAR(255),
  phone VARCHAR(20) NULL,
  student_count INT NULL,
  message TEXT NULL,
  source VARCHAR(20) CHECK (source IN ('SCHOOLS_PAGE', 'TRIAL_BANNER')),
  school_id BIGINT NULL REFERENCES public.schools(id) ON DELETE SET NULL,
  status VARCHAR(12) DEFAULT 'NEW' CHECK (status IN ('NEW', 'CONTACTED', 'WON', 'LOST')),
  notes VARCHAR(500) NULL,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_school_leads_created_at
  ON public.school_leads (created_at);

SELECT table_name
FROM information_schema.tables
WHERE table_schema = 'public'
  AND table_name IN ('school_signups', 'school_consents', 'school_leads')
ORDER BY table_name;
