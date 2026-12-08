package tech.arkasodhara.tracker;

import android.os.Bundle;
import android.util.Log;

import androidx.credentials.CredentialManager;
import androidx.credentials.CredentialManagerCallback;
import androidx.credentials.CustomCredential;
import androidx.credentials.GetCredentialRequest;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.exceptions.GetCredentialException;
import androidx.core.content.ContextCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.libraries.identity.googleid.GetGoogleIdOption;
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential;

@CapacitorPlugin(name = "GoogleSignIn")
public class GoogleSignInPlugin extends Plugin {

    private static final String TAG = "GoogleSignIn";

    @PluginMethod
    public void signIn(PluginCall call) {
        String serverClientId = getContext().getString(R.string.google_web_client_id);
        if (serverClientId == null || serverClientId.isEmpty()) {
            call.reject("Google web client ID is not configured");
            return;
        }

        getActivity().runOnUiThread(() -> {
            try {
                GetGoogleIdOption googleIdOption = new GetGoogleIdOption.Builder()
                    .setFilterByAuthorizedAccounts(false)
                    .setServerClientId(serverClientId)
                    .setAutoSelectEnabled(false)
                    .build();

                GetCredentialRequest request = new GetCredentialRequest.Builder()
                    .addCredentialOption(googleIdOption)
                    .build();

                CredentialManager credentialManager = CredentialManager.create(getContext());
                credentialManager.getCredentialAsync(
                    getActivity(),
                    request,
                    null,
                    ContextCompat.getMainExecutor(getContext()),
                    new CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
                        @Override
                        public void onResult(GetCredentialResponse response) {
                            if (response.getCredential() instanceof CustomCredential) {
                                CustomCredential credential = (CustomCredential) response.getCredential();
                                if (GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL.equals(credential.getType())) {
                                    try {
                                        GoogleIdTokenCredential googleCredential =
                                            GoogleIdTokenCredential.createFrom(credential.getData());
                                        JSObject result = new JSObject();
                                        result.put("idToken", googleCredential.getIdToken());
                                        call.resolve(result);
                                        return;
                                    } catch (Exception error) {
                                        call.reject("Could not read Google ID token: " + error.getMessage());
                                        return;
                                    }
                                }
                            }
                            call.reject("Google sign-in did not return an ID token");
                        }

                        @Override
                        public void onError(GetCredentialException error) {
                            Log.w(TAG, "Google sign-in failed", error);
                            call.reject(error.getMessage() != null ? error.getMessage() : "Google sign-in failed");
                        }
                    }
                );
            } catch (Exception error) {
                Log.e(TAG, "Could not start Google sign-in", error);
                call.reject(error.getMessage() != null ? error.getMessage() : "Google sign-in failed");
            }
        });
    }
}
