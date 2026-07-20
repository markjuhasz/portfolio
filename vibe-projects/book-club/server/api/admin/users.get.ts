import { getProfiles } from '../../utils/mock-data';
import { getProfilesFromNeon } from '../../utils/neon-data';

export default defineEventHandler(async () => {
  const itemsNeon = await getProfilesFromNeon();
  const items = itemsNeon ?? getProfiles();
  return { items };
});
