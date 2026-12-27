update public.ai_models
set
  slug = 'rike-live-1',
  name = 'RIKE Live 1.0',
  description = 'Default live model for everyday chats.'
where slug = 'rike-demo-1';

update public.ai_models
set description = 'Shorter, quicker live replies.'
where slug = 'rike-fast';

update public.ai_models
set description = 'Detailed live replies for Pro and Business plans.'
where slug = 'rike-pro';

update public.ai_models
set description = 'Image-aware live model for Pro and Business plans.'
where slug = 'rike-vision';
