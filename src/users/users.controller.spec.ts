import { Test, TestingModule } from '@nestjs/testing';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { Users } from './entities/users.entity';
import {
	Permission,
	PermissionLevel,
	PermissionModule,
	PermissionScope,
} from '../access-profile/entities/access-profile.entity';
import {
	AuthenticatedRequest,
	AuthenticatedUser,
} from '../auth/types/authenticated-user';

describe('UsersController', () => {
	let controller: UsersController;
	let mockUsersService: {
		create: jest.Mock;
		findAll: jest.Mock;
		findOneOrFail: jest.Mock;
		update: jest.Mock;
		inactiveUser: jest.Mock;
	};
	let userData: Omit<Users, 'password'>;
	let authenticatedRequest: AuthenticatedRequest;

	beforeEach(async () => {
		mockUsersService = {
			create: jest.fn(),
			findAll: jest.fn(),
			findOneOrFail: jest.fn(),
			update: jest.fn(),
			inactiveUser: jest.fn(),
		};
		userData = {
			id: 'uuid-user',
			name: 'John Doe',
			email: 'johndoe@email.com',
			access_profile_id: 'uuid-access-profile',
			church_id: 'uuid-church',
			member_id: 'uuid-member',
			status: 'ACTIVE',
			createdAt: new Date(),
			updatedAt: new Date(),
		};
		const authenticatedUser: AuthenticatedUser = {
			id: 'uuid-authenticated-user',
			email: 'authenticated@email.com',
			accessProfileId: 'uuid-access-profile',
			churchId: 'uuid-church',
			tokenType: 'access',
		};
		const permissions = {
			[PermissionModule.USERS]: {
				permission: PermissionLevel.FULL,
				scope: PermissionScope.OWN_CHURCH,
			},
		} as unknown as Permission;
		authenticatedRequest = {
			user: authenticatedUser,
			permissions,
		} as unknown as AuthenticatedRequest;

		const module: TestingModule = await Test.createTestingModule({
			controllers: [UsersController],
			providers: [
				{
					provide: UsersService,
					useValue: mockUsersService,
				},
			],
		}).compile();

		controller = module.get<UsersController>(UsersController);
	});

	it('deve ser possível criar um usuário', async () => {
		const createUserDto: CreateUserDto = {
			name: 'John Doe',
			email: 'johndoe@email.com',
			password: '12345678',
			access_profile_id: 'uuid-access-profile',
		};

		mockUsersService.create.mockResolvedValue(userData);

		const result = await controller.create(createUserDto, authenticatedRequest);

		expect(result).toEqual(userData);
		expect(mockUsersService.create).toHaveBeenCalledWith(
			createUserDto,
			authenticatedRequest.user,
			authenticatedRequest.permissions,
		);
	});

	it('deve ser possível listar todos os usuários', async () => {
		mockUsersService.findAll.mockResolvedValue([userData]);

		const result = await controller.findAll(authenticatedRequest);

		expect(result).toEqual([userData]);
		expect(mockUsersService.findAll).toHaveBeenCalledWith(
			authenticatedRequest.user,
			authenticatedRequest.permissions,
		);
	});

	it('deve ser possível buscar um usuário pelo seu id', async () => {
		mockUsersService.findOneOrFail.mockResolvedValue(userData);

		const result = await controller.findOne('uuid-user', authenticatedRequest);

		expect(result).toEqual(userData);
		expect(mockUsersService.findOneOrFail).toHaveBeenCalledWith(
			'uuid-user',
			authenticatedRequest.user,
			authenticatedRequest.permissions,
		);
	});

	it('deve ser possível atualizar um usuário', async () => {
		const updateUserDto: UpdateUserDto = {
			name: 'John Updated',
		};
		const updatedUser: Omit<Users, 'password'> = {
			...userData,
			...updateUserDto,
		};

		mockUsersService.update.mockResolvedValue(updatedUser);

		const result = await controller.update(
			'uuid-user',
			updateUserDto,
			authenticatedRequest,
		);

		expect(result).toEqual(updatedUser);
		expect(mockUsersService.update).toHaveBeenCalledWith(
			'uuid-user',
			updateUserDto,
			authenticatedRequest.user,
			authenticatedRequest.permissions,
		);
	});

	it('deve ser possível inativar um usuário', async () => {
		await controller.inactiveUser('uuid-user', authenticatedRequest);

		expect(mockUsersService.inactiveUser).toHaveBeenCalledWith(
			'uuid-user',
			authenticatedRequest.user,
			authenticatedRequest.permissions,
		);
	});
});
