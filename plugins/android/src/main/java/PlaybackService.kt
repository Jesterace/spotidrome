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
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.session.MediaSession
import androidx.media3.session.MediaSessionService

class PlaybackService : MediaSessionService() {
    private lateinit var player: ExoPlayer
    private lateinit var session: MediaSession
    private lateinit var audioManager: AudioManager
    private var resumeAfterBluetoothReconnect = false

    private val noisyReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            if (intent?.action == AudioManager.ACTION_AUDIO_BECOMING_NOISY && player.isPlaying) {
                resumeAfterBluetoothReconnect = hasBluetoothOutput()
                player.pause()
            }
        }
    }

    private val deviceCallback = object : AudioDeviceCallback() {
        override fun onAudioDevicesRemoved(removedDevices: Array<out AudioDeviceInfo>) {
            if (removedDevices.any(::isBluetoothOutput) && (player.isPlaying || player.playWhenReady)) {
                resumeAfterBluetoothReconnect = true
                player.pause()
            }
        }

        override fun onAudioDevicesAdded(addedDevices: Array<out AudioDeviceInfo>) {
            if (resumeAfterBluetoothReconnect && addedDevices.any(::isBluetoothOutput)) {
                resumeAfterBluetoothReconnect = false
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
        session = MediaSession.Builder(this, player).build()
        audioManager = getSystemService(AUDIO_SERVICE) as AudioManager
        audioManager.registerAudioDeviceCallback(deviceCallback, null)
        registerReceiver(noisyReceiver, IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY))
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

    private fun clearBluetoothResume() { resumeAfterBluetoothReconnect = false }

    companion object {
        @Volatile private var current: PlaybackService? = null
        fun cancelBluetoothResume() { current?.clearBluetoothResume() }
    }
}
