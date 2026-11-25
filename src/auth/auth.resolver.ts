import { Args, Context, Mutation, Query, Resolver } from '@nestjs/graphql';
import { AuthService } from './auth.service.js';
import { AuthPayload, LoginInput, ProfileInput, RegisterInput, ViewPreferencesInput } from './auth.types.js';
import { User } from './user.schema.js';

type GraphqlRequest = { headers: { authorization?: string } };

@Resolver()
export class AuthResolver {
  constructor(private readonly auth: AuthService) {}

  @Mutation(() => AuthPayload)
  register(@Args('input') input: RegisterInput): Promise<AuthPayload> {
    return this.auth.register(input);
  }

  @Mutation(() => AuthPayload)
  login(@Args('input') input: LoginInput): Promise<AuthPayload> {
    return this.auth.login(input);
  }

  @Mutation(() => AuthPayload)
  loginWithGoogle(@Args('firebaseIdToken') firebaseIdToken: string): Promise<AuthPayload> {
    return this.auth.loginWithGoogle(firebaseIdToken);
  }

  /** Exchanges a valid session for a fresh one (clients call it at most about once a day). */
  @Mutation(() => AuthPayload)
  renewSession(@Context('req') request: GraphqlRequest): Promise<AuthPayload> {
    return this.auth.renewSession(request.headers.authorization);
  }

  @Query(() => User)
  me(@Context('req') request: GraphqlRequest): Promise<User> {
    return this.auth.currentUser(request.headers.authorization);
  }

  @Query(() => String, { nullable: true })
  async profilePhoto(@Context('req') request: GraphqlRequest): Promise<string | null> {
    const user = await this.auth.currentUser(request.headers.authorization);
    return this.auth.profilePhoto(user.id);
  }

  @Mutation(() => User)
  async updateProfilePhoto(
    @Args('photo', { type: () => String, nullable: true }) photo: string | null,
    @Context('req') request: GraphqlRequest,
  ): Promise<User> {
    const user = await this.auth.currentUser(request.headers.authorization);
    return this.auth.updateProfilePhoto(user.id, photo);
  }

  @Mutation(() => User)
  async updateProfile(
    @Args('input') input: ProfileInput,
    @Context('req') request: GraphqlRequest,
  ): Promise<User> {
    const user = await this.auth.currentUser(request.headers.authorization);
    return this.auth.updateProfile(user.id, input);
  }

  @Mutation(() => User)
  async setOnboardingCompleted(@Args('completed') completed: boolean, @Context('req') request: GraphqlRequest): Promise<User> {
    const user = await this.auth.currentUser(request.headers.authorization);
    return this.auth.setOnboardingCompleted(user.id, completed);
  }

  /** Where the person left Brainy, so every device reopens the same way. */
  @Mutation(() => User)
  async saveViewPreferences(@Args('input') input: ViewPreferencesInput, @Context('req') request: GraphqlRequest): Promise<User> {
    const user = await this.auth.currentUser(request.headers.authorization);
    return this.auth.saveViewPreferences(user.id, input);
  }
}
