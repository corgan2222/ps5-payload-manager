import { t } from 'i18next';

// This file exists solely to allow i18next-parser to extract category names 
// from the default payloads.json repository into the Crowdin translation files.
// We don't expect these to change often, but if they do, add them here.
export const extractCategories = () => {
  t('category.Utilities & Tools', 'Tools');
  t('category.Loaders', 'Loaders');
  t('category.System & Jailbreak', 'System & Jailbreak');
  t('category.Networking & Servers', 'Network');
  t('category.Games', 'Games');
  t('category.Files & Saves', 'Files & Saves');
  t('category.Monitoring & Debugging', 'Monitoring');
  t('category.AI', 'AI');
  t('category.Dev & Debug', 'Dev & Debug');
};
