package org.spotidrome.nativeplayer

import org.junit.Assert.*
import org.junit.Test

class BluetoothResumePolicyTest {
    @Test fun optOutNeverResumes() {
        val policy = BluetoothResumePolicy()
        policy.disconnected(false, true)
        assertFalse(policy.reconnected(true))
    }
    @Test fun interruptedPlaybackResumesOnlyOnce() {
        val policy = BluetoothResumePolicy()
        policy.disconnected(true, true)
        assertTrue(policy.reconnected(true))
        assertFalse(policy.reconnected(true))
    }
    @Test fun manualPauseCancelsPendingResume() {
        val policy = BluetoothResumePolicy()
        policy.disconnected(true, true)
        policy.manualPause()
        assertFalse(policy.reconnected(true))
    }
    @Test fun alreadyPausedTrackDoesNotResume() {
        val policy = BluetoothResumePolicy()
        policy.disconnected(true, false)
        assertFalse(policy.reconnected(true))
    }
    @Test fun duplicateDisconnectDoesNotLoseResume() {
        val policy = BluetoothResumePolicy()
        policy.disconnected(true, true)
        policy.disconnected(true, false)
        assertTrue(policy.reconnected(true))
    }
    @Test fun disablingBeforeReconnectCancelsResume() {
        val policy = BluetoothResumePolicy()
        policy.disconnected(true, true)
        assertFalse(policy.reconnected(false))
        assertFalse(policy.reconnected(true))
    }
}
