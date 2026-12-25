import {createLocaleCopies, versionHistoryCopies} from '@tof-hub/i18n';

export const HISTORY_COPY = createLocaleCopies({
  ...versionHistoryCopies, 'zh-Hans': versionHistoryCopies['zh-CN'], 'zh-Hans-SG': versionHistoryCopies['zh-CN'],
});
