-- Zenzele Guide financial workspaces. Every financial record belongs to one
-- workspace; RLS never relies on a client-supplied user or tenant id.

-- Kept here as well as the original application migration so this financial
-- module can bootstrap a new Supabase project on its own.
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE TYPE public.workspace_kind AS ENUM ('personal', 'business', 'organisation');
CREATE TYPE public.workspace_member_role AS ENUM ('owner', 'admin', 'finance', 'approver', 'member', 'viewer');
CREATE TYPE public.invoice_status AS ENUM ('draft', 'sent', 'partially_paid', 'paid', 'overdue', 'void');

CREATE TABLE public.workspaces (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kind public.workspace_kind NOT NULL,
  name TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 120),
  legal_name TEXT,
  currency_code CHAR(3) NOT NULL DEFAULT 'ZAR' CHECK (currency_code ~ '^[A-Z]{3}$'),
  financial_year_start_month SMALLINT NOT NULL DEFAULT 3 CHECK (financial_year_start_month BETWEEN 1 AND 12),
  created_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.workspace_members (
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.workspace_member_role NOT NULL DEFAULT 'member',
  invited_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, user_id)
);

CREATE INDEX workspace_members_by_user ON public.workspace_members (user_id, workspace_id);
CREATE TRIGGER trg_workspaces_updated BEFORE UPDATE ON public.workspaces FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Security-definer helpers avoid recursive RLS evaluation. They are intentionally
-- not callable by application roles; policies run as the table owner.
CREATE OR REPLACE FUNCTION public.workspace_role(_workspace_id UUID, _user_id UUID)
RETURNS public.workspace_member_role
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT role FROM public.workspace_members
  WHERE workspace_id = _workspace_id AND user_id = _user_id
$$;

CREATE OR REPLACE FUNCTION public.can_manage_workspace(_workspace_id UUID, _user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.workspace_role(_workspace_id, _user_id) IN ('owner', 'admin')
$$;

REVOKE EXECUTE ON FUNCTION public.workspace_role(UUID, UUID) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.can_manage_workspace(UUID, UUID) FROM PUBLIC, anon, authenticated;

ALTER TABLE public.workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_members ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.workspaces, public.workspace_members TO authenticated;
GRANT ALL ON public.workspaces, public.workspace_members TO service_role;

CREATE POLICY "workspace members can read workspace" ON public.workspaces FOR SELECT TO authenticated
  USING (public.workspace_role(id, auth.uid()) IS NOT NULL);
CREATE POLICY "user creates own workspace" ON public.workspaces FOR INSERT TO authenticated
  WITH CHECK (created_by = auth.uid());
CREATE POLICY "workspace managers update workspace" ON public.workspaces FOR UPDATE TO authenticated
  USING (public.can_manage_workspace(id, auth.uid())) WITH CHECK (public.can_manage_workspace(id, auth.uid()));
CREATE POLICY "workspace owners delete workspace" ON public.workspaces FOR DELETE TO authenticated
  USING (public.workspace_role(id, auth.uid()) = 'owner');

CREATE POLICY "members can read their workspace memberships" ON public.workspace_members FOR SELECT TO authenticated
  USING (public.workspace_role(workspace_id, auth.uid()) IS NOT NULL);
CREATE POLICY "workspace managers add members" ON public.workspace_members FOR INSERT TO authenticated
  WITH CHECK (public.can_manage_workspace(workspace_id, auth.uid()));
CREATE POLICY "workspace managers update members" ON public.workspace_members FOR UPDATE TO authenticated
  USING (public.can_manage_workspace(workspace_id, auth.uid())) WITH CHECK (public.can_manage_workspace(workspace_id, auth.uid()));
CREATE POLICY "workspace managers remove members" ON public.workspace_members FOR DELETE TO authenticated
  USING (public.can_manage_workspace(workspace_id, auth.uid()) AND user_id <> auth.uid());

-- A server-side onboarding action creates the first owner membership in the
-- same transaction as the workspace. Clients cannot grant themselves a role.
CREATE OR REPLACE FUNCTION public.create_workspace(_kind public.workspace_kind, _name TEXT)
RETURNS public.workspaces
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE result public.workspaces;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication is required'; END IF;
  INSERT INTO public.workspaces (kind, name, created_by)
  VALUES (_kind, trim(_name), auth.uid()) RETURNING * INTO result;
  INSERT INTO public.workspace_members (workspace_id, user_id, role)
  VALUES (result.id, auth.uid(), 'owner');
  RETURN result;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.create_workspace(public.workspace_kind, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_workspace(public.workspace_kind, TEXT) TO authenticated;

CREATE TABLE public.contacts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 160),
  email TEXT,
  phone TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX contacts_by_workspace ON public.contacts(workspace_id);
CREATE TRIGGER trg_contacts_updated BEFORE UPDATE ON public.contacts FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE public.invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  contact_id UUID REFERENCES public.contacts(id) ON DELETE SET NULL,
  invoice_number TEXT NOT NULL,
  status public.invoice_status NOT NULL DEFAULT 'draft',
  issue_date DATE NOT NULL DEFAULT CURRENT_DATE,
  due_date DATE,
  currency_code CHAR(3) NOT NULL DEFAULT 'ZAR' CHECK (currency_code ~ '^[A-Z]{3}$'),
  subtotal_cents BIGINT NOT NULL DEFAULT 0 CHECK (subtotal_cents >= 0),
  tax_cents BIGINT NOT NULL DEFAULT 0 CHECK (tax_cents >= 0),
  total_cents BIGINT NOT NULL DEFAULT 0 CHECK (total_cents >= 0),
  amount_paid_cents BIGINT NOT NULL DEFAULT 0 CHECK (amount_paid_cents >= 0),
  recipient_token UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  notes TEXT,
  created_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, invoice_number),
  CHECK (due_date IS NULL OR due_date >= issue_date),
  CHECK (amount_paid_cents <= total_cents)
);
CREATE INDEX invoices_by_workspace_status ON public.invoices(workspace_id, status, due_date);
CREATE TRIGGER trg_invoices_updated BEFORE UPDATE ON public.invoices FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE public.invoice_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id UUID NOT NULL REFERENCES public.invoices(id) ON DELETE CASCADE,
  description TEXT NOT NULL CHECK (char_length(trim(description)) BETWEEN 1 AND 500),
  quantity NUMERIC(12,3) NOT NULL DEFAULT 1 CHECK (quantity > 0),
  unit_price_cents BIGINT NOT NULL CHECK (unit_price_cents >= 0),
  tax_rate NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (tax_rate BETWEEN 0 AND 100),
  line_total_cents BIGINT NOT NULL CHECK (line_total_cents >= 0),
  position SMALLINT NOT NULL DEFAULT 0
);
CREATE INDEX invoice_items_by_invoice ON public.invoice_items(invoice_id, position);

ALTER TABLE public.contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoice_items ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.contacts, public.invoices, public.invoice_items TO authenticated;
GRANT ALL ON public.contacts, public.invoices, public.invoice_items TO service_role;

CREATE POLICY "workspace members read contacts" ON public.contacts FOR SELECT TO authenticated
  USING (public.workspace_role(workspace_id, auth.uid()) IS NOT NULL);
CREATE POLICY "workspace editors create contacts" ON public.contacts FOR INSERT TO authenticated
  WITH CHECK (public.workspace_role(workspace_id, auth.uid()) IN ('owner', 'admin', 'finance', 'member'));
CREATE POLICY "workspace editors update contacts" ON public.contacts FOR UPDATE TO authenticated
  USING (public.workspace_role(workspace_id, auth.uid()) IN ('owner', 'admin', 'finance', 'member'))
  WITH CHECK (public.workspace_role(workspace_id, auth.uid()) IN ('owner', 'admin', 'finance', 'member'));
CREATE POLICY "workspace editors delete contacts" ON public.contacts FOR DELETE TO authenticated
  USING (public.workspace_role(workspace_id, auth.uid()) IN ('owner', 'admin', 'finance', 'member'));
CREATE POLICY "workspace members read invoices" ON public.invoices FOR SELECT TO authenticated
  USING (public.workspace_role(workspace_id, auth.uid()) IS NOT NULL);
CREATE POLICY "finance users create invoices" ON public.invoices FOR INSERT TO authenticated
  WITH CHECK (created_by = auth.uid() AND public.workspace_role(workspace_id, auth.uid()) IN ('owner', 'admin', 'finance'));
CREATE POLICY "finance users update invoices" ON public.invoices FOR UPDATE TO authenticated
  USING (public.workspace_role(workspace_id, auth.uid()) IN ('owner', 'admin', 'finance'))
  WITH CHECK (public.workspace_role(workspace_id, auth.uid()) IN ('owner', 'admin', 'finance'));
CREATE POLICY "managers delete invoices" ON public.invoices FOR DELETE TO authenticated
  USING (public.workspace_role(workspace_id, auth.uid()) IN ('owner', 'admin'));
CREATE POLICY "workspace members read invoice items" ON public.invoice_items FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.invoices i WHERE i.id = invoice_id AND public.workspace_role(i.workspace_id, auth.uid()) IS NOT NULL));
CREATE POLICY "finance users manage invoice items" ON public.invoice_items FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.invoices i WHERE i.id = invoice_id AND public.workspace_role(i.workspace_id, auth.uid()) IN ('owner', 'admin', 'finance')))
  WITH CHECK (EXISTS (SELECT 1 FROM public.invoices i WHERE i.id = invoice_id AND public.workspace_role(i.workspace_id, auth.uid()) IN ('owner', 'admin', 'finance')));

CREATE TABLE public.workspace_audit_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  actor_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  action TEXT NOT NULL CHECK (char_length(action) BETWEEN 1 AND 120),
  target_type TEXT NOT NULL CHECK (char_length(target_type) BETWEEN 1 AND 80),
  target_id UUID,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX workspace_audit_by_workspace ON public.workspace_audit_log(workspace_id, created_at DESC);
ALTER TABLE public.workspace_audit_log ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.workspace_audit_log TO authenticated;
GRANT ALL ON public.workspace_audit_log TO service_role;
CREATE POLICY "managers read workspace audit log" ON public.workspace_audit_log FOR SELECT TO authenticated
  USING (public.can_manage_workspace(workspace_id, auth.uid()));
