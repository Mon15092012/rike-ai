-- Align direct authenticated table access with the owner-scoped conversation API.
-- Tenant membership grants tenant visibility, but it does not grant access to
-- another member's private conversations, messages, feedback, or attachments.
-- Trusted server routes continue to use the service role after checking both
-- the signed-in user and tenant membership/ownership.

drop policy if exists conversations_member_access on public.conversations;
drop policy if exists conversations_owner_access on public.conversations;
create policy conversations_owner_access on public.conversations
  for all to authenticated
  using (
    created_by = (select auth.uid())
    and public.has_tenant_membership(tenant_id)
  )
  with check (
    created_by = (select auth.uid())
    and public.has_tenant_membership(tenant_id)
  );

drop policy if exists messages_member_access on public.messages;
drop policy if exists messages_owner_access on public.messages;
create policy messages_owner_access on public.messages
  for all to authenticated
  using (
    exists (
      select 1
      from public.conversations c
      where c.tenant_id = messages.tenant_id
        and c.id = messages.conversation_id
        and c.created_by = (select auth.uid())
        and public.has_tenant_membership(c.tenant_id)
    )
  )
  with check (
    exists (
      select 1
      from public.conversations c
      where c.tenant_id = messages.tenant_id
        and c.id = messages.conversation_id
        and c.created_by = (select auth.uid())
        and public.has_tenant_membership(c.tenant_id)
    )
  );

drop policy if exists attachments_member_access on public.attachment_metadata;
drop policy if exists attachments_owner_access on public.attachment_metadata;
create policy attachments_owner_access on public.attachment_metadata
  for all to authenticated
  using (
    exists (
      select 1
      from public.messages m
      join public.conversations c
        on c.tenant_id = m.tenant_id and c.id = m.conversation_id
      where m.tenant_id = attachment_metadata.tenant_id
        and m.id = attachment_metadata.message_id
        and c.created_by = (select auth.uid())
        and public.has_tenant_membership(c.tenant_id)
    )
  )
  with check (
    exists (
      select 1
      from public.messages m
      join public.conversations c
        on c.tenant_id = m.tenant_id and c.id = m.conversation_id
      where m.tenant_id = attachment_metadata.tenant_id
        and m.id = attachment_metadata.message_id
        and c.created_by = (select auth.uid())
        and public.has_tenant_membership(c.tenant_id)
    )
  );

comment on policy conversations_owner_access on public.conversations
  is 'Authenticated users can access only conversations they created in a tenant they belong to.';
comment on policy messages_owner_access on public.messages
  is 'Authenticated users can access messages only through their own conversations.';
comment on policy attachments_owner_access on public.attachment_metadata
  is 'Authenticated users can access attachment metadata only through their own conversations.';
