package org.spotidrome.nativeplayer

/** Remembers only a route interruption during this live playback session. */
class BluetoothResumePolicy {
    private var pending = false
    fun disconnected(enabled: Boolean, playing: Boolean) {
        // Duplicate noisy/device callbacks must not erase an already armed resume.
        if (playing) pending = enabled
    }
    fun manualPause() { pending = false }
    fun reconnected(enabled: Boolean): Boolean {
        val resume = pending && enabled
        pending = false
        return resume
    }
}
