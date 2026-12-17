-- Create invoices through one audited, permission-checked operation.
CREATE OR REPLACE FUNCTION public.create_draft_invoice(
  _workspace_id UUID,
  _invoice_number TEXT,
  _due_date DATE DEFAULT NULL
)
RETURNS public.invoices
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE result public.invoices;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication is required'; END IF;
  IF public.workspace_role(_workspace_id, auth.uid()) NOT IN ('owner', 'admin', 'finance') THEN
    RAISE EXCEPTION 'You do not have permission to create invoices in this workspace';
  END IF;
  IF char_length(trim(_invoice_number)) = 0 THEN RAISE EXCEPTION 'An invoice number is required'; END IF;

  INSERT INTO public.invoices (workspace_id, invoice_number, due_date, created_by)
  VALUES (_workspace_id, trim(_invoice_number), _due_date, auth.uid())
  RETURNING * INTO result;

  INSERT INTO public.workspace_audit_log (workspace_id, actor_id, action, target_type, target_id)
  VALUES (_workspace_id, auth.uid(), 'invoice.draft_created', 'invoice', result.id);
  RETURN result;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.create_draft_invoice(UUID, TEXT, DATE) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_draft_invoice(UUID, TEXT, DATE) TO authenticated;
