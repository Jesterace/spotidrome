package org.spotidrome.nativeplayer

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.media.AudioDeviceCallback
import android.media.AudioDeviceInfo
import android.media.AudioManager
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.ForwardingPlayer
import androidx.media3.common.util.UnstableApi
import androidx.core.content.ContextCompat
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.session.MediaSession
import androidx.media3.session.MediaSessionService

@androidx.annotation.OptIn(UnstableApi::class)
class PlaybackService : MediaSessionService() {
    private lateinit var player: ExoPlayer
    private lateinit var session: MediaSession
    private lateinit var audioManager: AudioManager
    private val resumePolicy = BluetoothResumePolicy()
    private var bluetoothConnected = false
    private fun autoResumeEnabled() = getSharedPreferences("playback", 0).getBoolean("bluetoothAutoResume", false)
    private fun pauseForRouteLoss() {
        resumePolicy.disconnected(autoResumeEnabled(), player.playWhenReady)
        player.pause()
    }

    private val noisyReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            if (intent?.action == AudioManager.ACTION_AUDIO_BECOMING_NOISY && player.playWhenReady) {
                if (bluetoothConnected) pauseForRouteLoss() else player.pause()
            }
        }
    }

    private val deviceCallback = object : AudioDeviceCallback() {
        override fun onAudioDevicesRemoved(removedDevices: Array<out AudioDeviceInfo>) {
            if (removedDevices.any(::isBluetoothOutput) && (player.isPlaying || player.playWhenReady)) {
                pauseForRouteLoss()
            }
            bluetoothConnected = hasBluetoothOutput()
        }

        override fun onAudioDevicesAdded(addedDevices: Array<out AudioDeviceInfo>) {
            bluetoothConnected = hasBluetoothOutput()
            if (addedDevices.any(::isBluetoothOutput) && resumePolicy.reconnected(autoResumeEnabled())) {
                // A killed/stopped service is never started by a Bluetooth broadcast.
                player.play()
            }
        }
    }

    override fun onCreate() {
        super.onCreate()
        current = this
        player = ExoPlayer.Builder(this).build().apply {
            setAudioAttributes(
                AudioAttributes.Builder()
                    .setUsage(C.USAGE_MEDIA)
                    .setContentType(C.AUDIO_CONTENT_TYPE_MUSIC)
                    .build(),
                true,
            )
            setHandleAudioBecomingNoisy(false)
        }
        val sessionPlayer = object : ForwardingPlayer(player) {
            override fun pause() { resumePolicy.manualPause(); super.pause() }
            override fun stop() { resumePolicy.manualPause(); super.stop() }
            override fun setPlayWhenReady(playWhenReady: Boolean) {
                if (!playWhenReady) resumePolicy.manualPause()
                super.setPlayWhenReady(playWhenReady)
            }
        }
        setListener(object : MediaSessionService.Listener {
            override fun onForegroundServiceStartNotAllowedException() {
                resumePolicy.manualPause()
                player.pause()
            }
        })
        session = MediaSession.Builder(this, sessionPlayer).build()
        audioManager = getSystemService(AUDIO_SERVICE) as AudioManager
        bluetoothConnected = hasBluetoothOutput()
        audioManager.registerAudioDeviceCallback(deviceCallback, null)
        ContextCompat.registerReceiver(this, noisyReceiver, IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY), ContextCompat.RECEIVER_EXPORTED)
    }

    override fun onGetSession(controllerInfo: MediaSession.ControllerInfo): MediaSession = session

    override fun onDestroy() {
        current = null
        unregisterReceiver(noisyReceiver)
        audioManager.unregisterAudioDeviceCallback(deviceCallback)
        session.release()
        player.release()
        super.onDestroy()
    }

    private fun hasBluetoothOutput(): Boolean = audioManager
        .getDevices(AudioManager.GET_DEVICES_OUTPUTS)
        .any(::isBluetoothOutput)

    private fun isBluetoothOutput(device: AudioDeviceInfo): Boolean = when (device.type) {
        AudioDeviceInfo.TYPE_BLUETOOTH_A2DP,
        AudioDeviceInfo.TYPE_BLUETOOTH_SCO,
        AudioDeviceInfo.TYPE_BLE_HEADSET,
        AudioDeviceInfo.TYPE_BLE_SPEAKER,
        AudioDeviceInfo.TYPE_HEARING_AID -> true
        else -> false
    }

    private fun clearBluetoothResume() { resumePolicy.manualPause() }

    companion object {
        @Volatile private var current: PlaybackService? = null
        fun cancelBluetoothResume() { current?.clearBluetoothResume() }
    }
}
