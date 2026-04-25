import SwiftUI

struct LoginView: View {
    @State private var username: String = ""
    @State private var password: String = ""
    @State private var isSubmitting = false
    @State private var errorMessage: String?
    @State private var signedInUser: String?

    var body: some View {
        Form {
            if let signedInUser {
                Section("geocaching.com") {
                    LabeledContent("Signed in as", value: signedInUser)
                    Button(role: .destructive) {
                        Task { await signOut() }
                    } label: {
                        Label("Sign out", systemImage: "rectangle.portrait.and.arrow.right")
                    }
                    .disabled(isSubmitting)
                }
            } else {
                Section("geocaching.com") {
                    TextField("Username or email", text: $username)
                        .textContentType(.username)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()

                    SecureField("Password", text: $password)
                        .textContentType(.password)

                    Button {
                        Task { await signIn() }
                    } label: {
                        if isSubmitting {
                            ProgressView()
                        } else {
                            Text("Sign in")
                        }
                    }
                    .disabled(isSubmitting || username.isEmpty || password.isEmpty)
                }

                if let errorMessage {
                    Section {
                        Text(errorMessage)
                            .foregroundStyle(.red)
                    }
                }

                Section {
                    Text("Credentials are stored in the iOS Keychain on this device only. They are sent only to geocaching.com over HTTPS.")
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                }
            }
        }
        .navigationTitle("Account")
        .task { refreshSignInState() }
    }

    private func refreshSignInState() {
        guard GCClient.shared.isSignedIn() else {
            signedInUser = nil
            return
        }
        let stored = (try? GCCredentials.load()) ?? nil
        signedInUser = stored?.username ?? "(session active)"
    }

    private func signIn() async {
        errorMessage = nil
        isSubmitting = true
        defer { isSubmitting = false }

        do {
            try await GCClient.shared.signIn(username: username, password: password)
            try GCCredentials.save(username: username, password: password)
            password = ""
            refreshSignInState()
        } catch let error as GCAuthError {
            errorMessage = error.errorDescription
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func signOut() async {
        isSubmitting = true
        defer { isSubmitting = false }
        await GCClient.shared.signOut()
        try? GCCredentials.clear()
        refreshSignInState()
    }
}
