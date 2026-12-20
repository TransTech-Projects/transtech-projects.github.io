/// <reference types="astro/client" />
interface ImportMetaEnv {
  readonly PUBLIC_SITE_MODE?: 'preview' | 'production';
  readonly PUBLIC_CONTACT_ENDPOINT?: string;
}
