import {describe, it, expect, beforeEach, afterEach, vi} from 'vitest';
import {setActivePinia, createPinia} from 'pinia';
import {useRootStore} from '@/stores/root-store';
import {locationService} from '@/services/utilities/location-cordova-service';

const PERMISSION_STATUS = {
    GRANTED: 'GRANTED',
    GRANTED_WHEN_IN_USE: 'authorized_when_in_use',
    DENIED_ONCE: 'DENIED_ONCE',
    DENIED_ALWAYS: 'DENIED_ALWAYS',
    NOT_REQUESTED: 'NOT_REQUESTED'
};

function stubDiagnostic(grantedStatus) {
    vi.stubGlobal('cordova', {
        plugins: {
            diagnostic: {
                permissionStatus: PERMISSION_STATUS,
                isLocationAuthorized: vi.fn((success) => success(false)),
                getLocationAuthorizationStatus: vi.fn((success) => success(grantedStatus)),
                requestLocationAuthorization: vi.fn((success) => success(grantedStatus))
            }
        }
    });
}

describe('location-cordova-service requestLocationPermission', () => {
    beforeEach(() => {
        setActivePinia(createPinia());
        useRootStore().device = {platform: 'android'};
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it('starts watching when Android grants location while in use', () => {
        stubDiagnostic(PERMISSION_STATUS.GRANTED_WHEN_IN_USE);
        const startWatching = vi.spyOn(locationService, 'startWatching').mockImplementation(() => {});

        locationService.requestLocationPermission();

        expect(useRootStore().geolocationPermission).toBe(true);
        expect(startWatching).toHaveBeenCalledOnce();
    });

    it('starts watching when location is fully granted', () => {
        stubDiagnostic(PERMISSION_STATUS.GRANTED);
        const startWatching = vi.spyOn(locationService, 'startWatching').mockImplementation(() => {});

        locationService.requestLocationPermission();

        expect(useRootStore().geolocationPermission).toBe(true);
        expect(startWatching).toHaveBeenCalledOnce();
    });
});
